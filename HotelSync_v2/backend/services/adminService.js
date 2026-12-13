const fs = require('fs');
const path = require('path');
const { pool, transaccion } = require('../config/db');
const Reserva = require('../models/Reserva');
const lockService = require('./lockService');
const habitacionService = require('./habitacionService');
const auditoria = require('./auditoriaService');
const realtime = require('./realtime');
const HttpError = require('../utils/HttpError');
const { esFecha } = require('../utils/fechas');
const { LOG_DIR } = require('../logger');

const NIVELES_LOG = ['error', 'warn', 'info', 'http', 'verbose', 'debug'];

//contadores del panel de administrador
async function estadisticas() {
    const [habitaciones, ingresos, vigentes] = await Promise.all([
        habitacionService.listar(), Reserva.ingresos(), Reserva.vigentes(),
    ]);
    const porEstado = { disponible: 0, reservada: 0, ocupada: 0, limpieza: 0, mantenimiento: 0 };
    habitaciones.forEach((h) => { porEstado[h.estado] += 1; });
    const ocupacion = habitaciones.length ? Math.round((porEstado.ocupada / habitaciones.length) * 100) : 0;
    return { porEstado, totalHabitaciones: habitaciones.length, ocupacion, ingresos, reservasVigentes: vigentes.length, bloqueos: lockService.listar().length };
}

//quitar apartados temporales
async function liberarBloqueos(ctx) {
    const ids = lockService.liberarTodos();
    ids.forEach((id) => realtime.emitir('habitacion-desbloqueada', { habitacionId: id }));
    const evento = await auditoria.registrar(pool, ctx, {
        accion: 'liberar_bloqueos', entidad: 'sistema', descripcion: `Se liberaron ${ids.length} bloqueo(s) temporal(es)`,
        detalle: { habitaciones: ids },
    });
    auditoria.publicar(evento);
    return { liberados: ids.length };
}

//resetear el hotel
async function resetear(ctx) {
    const resultado = await transaccion(async (conn) => {
        const [r1] = await conn.query(`UPDATE reservas SET estado = 'cancelada' WHERE estado IN ('activa','en_curso')`);
        const [r2] = await conn.query(`UPDATE habitaciones SET estado = 'disponible' WHERE estado <> 'disponible'`);
        const evento = await auditoria.registrar(conn, ctx, {
            accion: 'reset', entidad: 'sistema', descripcion: 'Hotel reseteado: reservas vigentes canceladas y habitaciones liberadas',
            detalle: { reservasCanceladas: r1.affectedRows, habitacionesLiberadas: r2.affectedRows },
        });
        return { reservasCanceladas: r1.affectedRows, habitacionesLiberadas: r2.affectedRows, evento };
    });
    lockService.liberarTodos();
    realtime.emitir('estado-reiniciado', {});
    auditoria.publicar(resultado.evento);
    const { evento, ...resumen } = resultado;
    return resumen;
}

//log mas reciente
function ultimoArchivo(prefijo) {
    if (!fs.existsSync(LOG_DIR)) return null;
    const archivos = fs.readdirSync(LOG_DIR)
        .filter((n) => n.startsWith(`${prefijo}-`) && n.endsWith('.log'))
        .map((n) => ({ nombre: n, fecha: fs.statSync(path.join(LOG_DIR, n)).mtimeMs }))
        .sort((a, b) => b.fecha - a.fecha);
    return archivos[0] ? archivos[0].nombre : null;
}

function leerEntradas(nombre) {
    return fs.readFileSync(path.join(LOG_DIR, nombre), 'utf-8')
        .split('\n').filter(Boolean)
        .map((linea) => { try { return JSON.parse(linea); } catch { return null; } })
        .filter(Boolean);
}

//conteo por nivel
function resumenLogs() {
    const nombre = ultimoArchivo('application');
    if (!nombre) throw HttpError.notFound('Todavía no existen archivos de log');
    const entradas = leerEntradas(nombre);
    const porNivel = {};
    const porModulo = {};
    entradas.forEach((e) => {
        porNivel[e.level] = (porNivel[e.level] || 0) + 1;
        porModulo[e.modulo || 'app'] = (porModulo[e.modulo || 'app'] || 0) + 1;
    });
    return { archivo: nombre, total: entradas.length, porNivel, porModulo };
}

//ultimas entradas filtradas
function leerLogs({ nivel, buscar, limite } = {}) {
    if (nivel && !NIVELES_LOG.includes(nivel)) throw HttpError.badRequest(`Nivel inválido. Use: ${NIVELES_LOG.join(', ')}`);
    const nombre = ultimoArchivo('application');
    if (!nombre) return { archivo: null, entradas: [] };
    const max = Math.min(Number(limite) || 100, 500);
    const tope = nivel ? NIVELES_LOG.indexOf(nivel) : NIVELES_LOG.length - 1;
    const texto = buscar ? String(buscar).toLowerCase() : '';
    const entradas = leerEntradas(nombre)
        .filter((e) => NIVELES_LOG.indexOf(e.level) <= tope)
        .filter((e) => !texto || JSON.stringify(e).toLowerCase().includes(texto))
        .slice(-max)
        .reverse();
    return { archivo: nombre, entradas };
}

function consultarAuditoria(q = {}) {
    if (q.desde && !esFecha(q.desde)) throw HttpError.badRequest('La fecha "desde" debe tener formato AAAA-MM-DD');
    if (q.hasta && !esFecha(q.hasta)) throw HttpError.badRequest('La fecha "hasta" debe tener formato AAAA-MM-DD');
    return auditoria.buscar({
        entidad: q.entidad, entidadId: q.entidadId ? Number(q.entidadId) : undefined, accion: q.accion,
        usuarioId: q.usuarioId ? Number(q.usuarioId) : undefined, desde: q.desde, hasta: q.hasta,
        limite: Math.min(Number(q.limite) || 100, 500),
    });
}

module.exports = { estadisticas, liberarBloqueos, resetear, resumenLogs, leerLogs, consultarAuditoria, accionesAuditoria: auditoria.acciones };
