const fs = require('fs');
const path = require('path');
const { pool, transaccion } = require('../config/db');
const Reserva = require('../models/Reserva');
const lockService = require('./lockService');
const Auditoria = require('../models/Auditoria');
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

//dias con archivo de log
function diasLogs() {
    if (!fs.existsSync(LOG_DIR)) return [];
    return fs.readdirSync(LOG_DIR)
        .map((n) => /^application-(\d{4}-\d{2}-\d{2})\.log$/.exec(n))
        .filter(Boolean)
        .map((m) => m[1])
        .sort()
        .reverse();
}

//archivo del dia pedido
function archivoDelDia(dia) {
    const dias = diasLogs();
    if (dia === undefined || dia === '') {
        if (!dias.length) throw HttpError.notFound('Todavía no existen archivos de log');
        return { dia: dias[0], nombre: `application-${dias[0]}.log` };
    }
    if (!esFecha(dia)) throw HttpError.badRequest('El día debe tener formato AAAA-MM-DD');
    if (!dias.includes(dia)) throw HttpError.notFound(`No hay logs del ${dia}`);
    return { dia, nombre: `application-${dia}.log` };
}

function leerEntradas(nombre) {
    return fs.readFileSync(path.join(LOG_DIR, nombre), 'utf-8')
        .split('\n').filter(Boolean)
        .map((linea) => { try { return JSON.parse(linea); } catch { return null; } })
        .filter(Boolean)
        .map((e) => ({ ...e, modulo: e.modulo || 'app' }));
}

//conteo por nivel y modulo
function resumenLogs({ dia } = {}) {
    const archivo = archivoDelDia(dia);
    const entradas = leerEntradas(archivo.nombre);
    const porNivel = {};
    const porModulo = {};
    entradas.forEach((e) => {
        porNivel[e.level] = (porNivel[e.level] || 0) + 1;
        porModulo[e.modulo] = (porModulo[e.modulo] || 0) + 1;
    });
    return { dia: archivo.dia, archivo: archivo.nombre, total: entradas.length, porNivel, porModulo, dias: diasLogs() };
}

//nivel exacto, no minimo
function leerLogs({ dia, nivel, modulo, buscar, limite } = {}) {
    if (nivel && !NIVELES_LOG.includes(nivel)) throw HttpError.badRequest(`Nivel inválido. Use: ${NIVELES_LOG.join(', ')}`);
    if (!diasLogs().length && !dia) return { dia: null, archivo: null, total: 0, entradas: [] };
    const archivo = archivoDelDia(dia);
    const max = Math.min(Number(limite) || 200, 1000);
    const texto = buscar ? String(buscar).toLowerCase() : '';
    const coinciden = leerEntradas(archivo.nombre)
        .filter((e) => !nivel || e.level === nivel)
        .filter((e) => !modulo || e.modulo === modulo)
        .filter((e) => !texto || JSON.stringify(e).toLowerCase().includes(texto));
    return { dia: archivo.dia, archivo: archivo.nombre, total: coinciden.length, entradas: coinciden.slice(-max).reverse() };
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

//cambios de cedula o nombre
async function cambiosSensibles(estado = 'pendiente') {
    if (!['pendiente', 'revisado', 'todos'].includes(estado)) {
        throw HttpError.badRequest('Estado inválido. Use: pendiente, revisado o todos');
    }
    const [cambios, pendientes] = await Promise.all([Auditoria.cambiosSensibles(estado), Auditoria.contarPendientes()]);
    return { pendientes, cambios };
}

//marcar cambio como revisado
async function revisarCambio(idTexto, ctx) {
    const id = Number(idTexto);
    if (!Number.isInteger(id) || id <= 0) throw HttpError.badRequest('Id de cambio inválido');
    await transaccion(async (conn) => {
        const cambio = await Auditoria.bloquearCambio(conn, id);
        if (!cambio) throw HttpError.notFound(`El cambio #${id} no existe`);
        if (await Auditoria.revision(conn, id)) throw HttpError.conflict('Este cambio ya fue revisado');
        await auditoria.registrar(conn, ctx, {
            accion: 'revisar_cambio', entidad: 'auditoria', entidadId: id,
            descripcion: `${ctx.usuario.nombre} revisó: ${cambio.descripcion}`,
        });
    });
    const pendientes = await Auditoria.contarPendientes();
    realtime.emitirARol('admin', 'cambio-sensible', { revisado: id });
    return { pendientes };
}

module.exports = {
    estadisticas, liberarBloqueos, resetear, resumenLogs, leerLogs, diasLogs, consultarAuditoria,
    accionesAuditoria: auditoria.acciones, cambiosSensibles, revisarCambio,
};
