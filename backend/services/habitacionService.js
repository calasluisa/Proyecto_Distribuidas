const { pool, transaccion } = require('../config/db');
const Habitacion = require('../models/Habitacion');
const Reserva = require('../models/Reserva');
const auditoria = require('./auditoriaService');
const realtime = require('./realtime');
const lockService = require('./lockService');
const HttpError = require('../utils/HttpError');
const { Validador, esEntero, idDeRuta } = require('../utils/validar');
const { hoy, esFecha } = require('../utils/fechas');

const ESTADOS = ['disponible', 'reservada', 'ocupada', 'limpieza', 'mantenimiento'];
const ACCIONES = ['checkin', 'checkout', 'limpieza-terminada', 'mantenimiento-on', 'mantenimiento-off'];

//calcula estado reservada
function armar(hab, actual) {
    let estado = hab.estadoFisico;
    if (estado === 'disponible' && actual && actual.estado === 'activa') estado = 'reservada';
    return {
        ...hab,
        estado,
        reservaActual: actual ? {
            id: actual.id, cliente: actual.cliente, cedula: actual.cedula,
            fechaEntrada: actual.fechaEntrada, fechaSalida: actual.fechaSalida, estado: actual.estado,
        } : null,
    };
}

//habitaciones con filtros
async function listar(filtros = {}) {
    const [habitaciones, actuales] = await Promise.all([Habitacion.todas(), Reserva.actuales(hoy())]);
    const porHabitacion = new Map();
    for (const r of actuales) {
        if (!porHabitacion.has(r.habitacionId)) porHabitacion.set(r.habitacionId, r);   //en_curso va primero
    }
    let lista = habitaciones.map((h) => armar(h, porHabitacion.get(h.id)));

    if (filtros.estado !== undefined && !ESTADOS.includes(filtros.estado)) {
        throw HttpError.badRequest(`Estado inválido. Use: ${ESTADOS.join(', ')}`);
    }
    if (filtros.piso !== undefined) lista = lista.filter((h) => h.piso === Number(filtros.piso));
    if (filtros.tipoId !== undefined) lista = lista.filter((h) => h.tipoId === Number(filtros.tipoId));
    if (filtros.estado !== undefined) lista = lista.filter((h) => h.estado === filtros.estado);
    return lista;
}

async function obtener(id) {
    const hab = await Habitacion.porId(id);
    if (!hab) return null;
    const actual = (await Reserva.actuales(hoy())).find((r) => r.habitacionId === id);
    return armar(hab, actual);
}

async function obtenerOFallar(id) {
    const hab = await obtener(id);
    if (!hab) throw HttpError.notFound(`La habitación ${id} no existe`);
    return hab;
}

const obtenerVarias = (ids) => Promise.all(ids.map(obtener));

async function buscarPorNumero(numero) {
    const hab = await Habitacion.porNumero(String(numero));
    return hab ? obtener(hab.id) : null;
}

async function catalogos() {
    const [pisos, tipos] = await Promise.all([Habitacion.pisos(), Habitacion.tipos()]);
    return { pisos, tipos };
}

//libres en un rango
async function disponibles(entrada, salida) {
    const v = new Validador();
    if (!esFecha(entrada)) v.error('entrada', 'La fecha de entrada debe tener formato AAAA-MM-DD');
    if (!esFecha(salida)) v.error('salida', 'La fecha de salida debe tener formato AAAA-MM-DD');
    if (esFecha(entrada) && esFecha(salida) && salida <= entrada) v.error('salida', 'La salida debe ser posterior a la entrada');
    v.verificar();

    const [ocupadas] = await pool.query(
        `SELECT DISTINCT rh.habitacion_id AS id FROM reservas r
         JOIN reserva_habitaciones rh ON rh.reserva_id = r.id
         WHERE r.estado IN ('activa','en_curso') AND r.fecha_entrada < ? AND r.fecha_salida > ?`, [salida, entrada]);
    const ids = new Set(ocupadas.map((o) => o.id));
    const lista = await listar();
    return lista.filter((h) => !ids.has(h.id) && h.estadoFisico !== 'mantenimiento');
}

//acciones de recepcion
async function cambiarEstado(habitacionId, accion, ctx) {
    if (!esEntero(habitacionId)) throw HttpError.badRequest('Habitación inválida');
    if (!ACCIONES.includes(accion)) throw HttpError.badRequest(`Acción no reconocida. Use: ${ACCIONES.join(', ')}`);

    const resultado = await transaccion(async (conn) => {
        //buscar reserva involucrada
        let reservaId = null;
        if (accion === 'checkin') reservaId = await Reserva.activaDeHoy(habitacionId, hoy(), conn);
        if (accion === 'checkout') reservaId = await Reserva.enCurso(habitacionId, conn);
        const ids = reservaId ? await Reserva.idsHabitaciones(reservaId, conn) : [habitacionId];
        if (!ids.includes(habitacionId)) ids.push(habitacionId);

        //bloquear filas
        const habs = await Habitacion.bloquear(conn, ids);
        const hab = habs.find((h) => h.id === habitacionId);
        if (!hab) throw HttpError.notFound('La habitación no existe');
        const fisico = hab.estadoFisico;
        let mensaje = '';
        let afectadas = [habitacionId];

        if (accion === 'checkin') {
            if (fisico !== 'disponible') throw HttpError.conflict(`La habitación ${hab.numero} no está disponible para check-in`);
            if (!reservaId) throw HttpError.conflict(`La habitación ${hab.numero} no tiene una reserva activa para hoy`);
            const reserva = await Reserva.bloquear(conn, reservaId);
            if (reserva.estado !== 'activa') throw HttpError.conflict('La reserva ya no está activa');
            const noLibre = habs.find((h) => h.estadoFisico !== 'disponible');
            if (noLibre) throw HttpError.conflict(`La habitación ${noLibre.numero} de la misma reserva no está disponible`);
            afectadas = habs.map((h) => h.id);
            await Habitacion.actualizarEstado(conn, afectadas, 'ocupada');
            await Reserva.cambiarEstado(conn, reservaId, 'en_curso');
            mensaje = `Check-in de la reserva #${reservaId} (habitación ${habs.map((h) => h.numero).join(', ')})`;

        } else if (accion === 'checkout') {
            if (fisico !== 'ocupada') throw HttpError.conflict(`La habitación ${hab.numero} no está ocupada`);
            afectadas = habs.filter((h) => h.estadoFisico === 'ocupada').map((h) => h.id);
            await Habitacion.actualizarEstado(conn, afectadas, 'limpieza');
            if (reservaId) {
                await Reserva.bloquear(conn, reservaId);
                await Reserva.cambiarEstado(conn, reservaId, 'finalizada');
            }
            const numeros = habs.filter((h) => afectadas.includes(h.id)).map((h) => h.numero).join(', ');
            mensaje = `Check-out en la habitación ${numeros}${reservaId ? ` (reserva #${reservaId})` : ''}`;

        } else if (accion === 'limpieza-terminada') {
            if (fisico !== 'limpieza') throw HttpError.conflict(`La habitación ${hab.numero} no está en limpieza`);
            await Habitacion.actualizarEstado(conn, [habitacionId], 'disponible');
            mensaje = `Limpieza terminada en la habitación ${hab.numero}`;

        } else if (accion === 'mantenimiento-on') {
            if (fisico !== 'disponible' && fisico !== 'limpieza') {
                throw HttpError.conflict(`La habitación ${hab.numero} no puede pasar a mantenimiento desde el estado ${fisico}`);
            }
            await Habitacion.actualizarEstado(conn, [habitacionId], 'mantenimiento');
            mensaje = `La habitación ${hab.numero} pasó a mantenimiento`;

        } else {
            if (fisico !== 'mantenimiento') throw HttpError.conflict(`La habitación ${hab.numero} no está en mantenimiento`);
            await Habitacion.actualizarEstado(conn, [habitacionId], 'disponible');
            mensaje = `La habitación ${hab.numero} terminó el mantenimiento`;
        }

        const evento = await auditoria.registrar(conn, ctx, {
            accion, entidad: 'habitacion', entidadId: habitacionId, descripcion: mensaje,
            detalle: { habitaciones: afectadas, estadoAnterior: fisico, reservaId },
        });
        return { reservaId, afectadas, evento };
    });

    //avisar a todos
    const habitaciones = await obtenerVarias(resultado.afectadas);
    const reserva = resultado.reservaId ? await Reserva.porId(resultado.reservaId) : null;
    realtime.emitir('estado-cambiado', { habitaciones, reserva, por: ctx.usuario.nombre, porId: ctx.usuario.id });
    auditoria.publicar(resultado.evento);
    return { habitacion: habitaciones.find((h) => h.id === habitacionId), habitaciones, reserva };
}

const ORDINALES = ['Primer', 'Segundo', 'Tercer', 'Cuarto', 'Quinto', 'Sexto', 'Séptimo', 'Octavo', 'Noveno', 'Décimo'];
const nombrePiso = (n) => (n <= ORDINALES.length ? `${ORDINALES[n - 1]} piso` : `Piso ${n}`);

//piso mas siguiente libre
function siguienteNumero(piso, usados) {
    const ocupados = new Set(usados);
    for (let n = 1; n <= 99; n++) {
        const numero = `${piso}${String(n).padStart(2, '0')}`;
        if (!ocupados.has(numero)) return numero;
    }
    return null;
}

//pisos, tipos y habitaciones
async function gestion() {
    const [habitaciones, pisos, tipos] = await Promise.all([Habitacion.conReservas(), Habitacion.pisos(), Habitacion.tipos()]);
    const conSiguiente = pisos.map((p) => ({
        ...p,
        siguiente: siguienteNumero(p.numero, habitaciones.filter((h) => h.pisoId === p.id).map((h) => h.numero)),
    }));
    return { pisos: conSiguiente, tipos, habitaciones };
}

async function validarTipo(tipoId) {
    if (!esEntero(tipoId)) throw HttpError.badRequest('Datos inválidos', [{ campo: 'tipoId', mensaje: 'Elija un tipo de habitación' }]);
    const tipos = await Habitacion.tipos();
    if (!tipos.some((t) => t.id === tipoId)) throw HttpError.badRequest('Datos inválidos', [{ campo: 'tipoId', mensaje: 'El tipo de habitación no existe' }]);
}

//numero lo genera el sistema
async function crear(datos, ctx) {
    const pisoId = datos && datos.pisoId;
    const tipoId = datos && datos.tipoId;
    if (!esEntero(pisoId)) throw HttpError.badRequest('Datos inválidos', [{ campo: 'pisoId', mensaje: 'Elija un piso' }]);
    await validarTipo(tipoId);

    const { id, evento } = await transaccion(async (conn) => {
        const piso = await Habitacion.bloquearPiso(conn, pisoId);
        if (!piso) throw HttpError.notFound('El piso no existe');
        const numero = siguienteNumero(piso.numero, await Habitacion.numerosDelPiso(conn, pisoId));
        if (!numero) throw HttpError.conflict(`El piso ${piso.numero} ya tiene 99 habitaciones`);
        const nuevoId = await Habitacion.crear(conn, { numero, pisoId, tipoId });
        const ev = await auditoria.registrar(conn, ctx, {
            accion: 'crear', entidad: 'habitacion', entidadId: nuevoId,
            descripcion: `Se creó la habitación ${numero}`, detalle: { numero, pisoId, tipoId },
        });
        return { id: nuevoId, evento: ev };
    });
    const habitacion = await obtener(id);
    realtime.emitir('catalogo-cambiado', {});
    auditoria.publicar(evento);
    return habitacion;
}

//solo cambia el tipo
async function actualizar(idTexto, datos, ctx) {
    const id = idDeRuta(idTexto);
    const otros = Object.keys(datos || {}).filter((k) => k !== 'tipoId');
    if (otros.length) throw HttpError.badRequest('Solo se puede cambiar el tipo de la habitación');
    const tipoId = datos && datos.tipoId;
    await validarTipo(tipoId);

    const evento = await transaccion(async (conn) => {
        const [actual] = await Habitacion.bloquear(conn, [id]);
        if (!actual) throw HttpError.notFound(`La habitación ${id} no existe`);
        if (actual.estadoFisico === 'ocupada') {
            throw HttpError.conflict(`La habitación ${actual.numero} tiene un huésped alojado. Cambie el tipo después del check-out.`);
        }
        if (actual.tipoId === tipoId) throw HttpError.badRequest('La habitación ya es de ese tipo');
        await Habitacion.actualizarTipo(conn, id, tipoId);
        return auditoria.registrar(conn, ctx, {
            accion: 'editar', entidad: 'habitacion', entidadId: id, descripcion: `Se cambió el tipo de la habitación ${actual.numero}`,
            detalle: { antes: { tipoId: actual.tipoId, tipo: actual.tipo }, despues: { tipoId } },
        });
    });
    const habitacion = await obtener(id);
    realtime.emitir('catalogo-cambiado', {});
    auditoria.publicar(evento);
    return habitacion;
}

//solo sin historial
async function eliminar(idTexto, ctx) {
    const id = idDeRuta(idTexto);
    const bloqueo = lockService.obtener(id);
    if (bloqueo) throw HttpError.conflict(`${bloqueo.usuario} está reservando esta habitación en este momento`);

    const evento = await transaccion(async (conn) => {
        const [actual] = await Habitacion.bloquear(conn, [id]);
        if (!actual) throw HttpError.notFound(`La habitación ${id} no existe`);
        const reservas = await Habitacion.totalReservas(conn, id);
        if (reservas > 0) {
            throw HttpError.conflict(
                `La habitación ${actual.numero} tiene ${reservas} reserva(s) en su historial y no se puede eliminar. Puede enviarla a mantenimiento.`,
                { codigo: 'CON_HISTORIAL', datos: { reservas } },
            );
        }
        await Habitacion.eliminar(conn, id);
        return auditoria.registrar(conn, ctx, {
            accion: 'eliminar', entidad: 'habitacion', entidadId: id, descripcion: `Se eliminó la habitación ${actual.numero}`,
            detalle: { numero: actual.numero, pisoId: actual.pisoId, tipoId: actual.tipoId },
        });
    });
    realtime.emitir('catalogo-cambiado', {});
    auditoria.publicar(evento);
    return { message: 'Habitación eliminada' };
}

//siguiente numero de piso
async function crearPiso(ctx) {
    const { piso, evento } = await transaccion(async (conn) => {
        const numero = (await Habitacion.ultimoPiso(conn)) + 1;
        const descripcion = nombrePiso(numero);
        const pisoId = await Habitacion.crearPiso(conn, { numero, descripcion });
        const ev = await auditoria.registrar(conn, ctx, {
            accion: 'crear', entidad: 'piso', entidadId: pisoId, descripcion: `Se agregó el ${descripcion.toLowerCase()}`, detalle: { numero },
        });
        return { piso: { id: pisoId, numero, descripcion }, evento: ev };
    });
    realtime.emitir('catalogo-cambiado', {});
    auditoria.publicar(evento);
    return piso;
}

module.exports = {
    ESTADOS, ACCIONES, listar, obtener, obtenerOFallar, obtenerVarias, buscarPorNumero,
    catalogos, disponibles, cambiarEstado, gestion, crear, actualizar, eliminar, crearPiso,
};
