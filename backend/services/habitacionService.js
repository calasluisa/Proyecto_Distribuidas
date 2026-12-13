const { pool, transaccion } = require('../config/db');
const Habitacion = require('../models/Habitacion');
const Reserva = require('../models/Reserva');
const auditoria = require('./auditoriaService');
const realtime = require('./realtime');
const HttpError = require('../utils/HttpError');
const { Validador, texto, esEntero, idDeRuta } = require('../utils/validar');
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

//validar habitacion
async function validarHabitacion(datos) {
    const numero = texto(datos && datos.numero);
    const pisoId = datos && datos.pisoId;
    const tipoId = datos && datos.tipoId;
    const v = new Validador();
    if (!/^\d{1,10}$/.test(numero)) v.error('numero', 'El número de habitación debe tener entre 1 y 10 dígitos');
    if (!esEntero(pisoId)) v.error('pisoId', 'El piso es obligatorio');
    if (!esEntero(tipoId)) v.error('tipoId', 'El tipo de habitación es obligatorio');
    v.verificar();
    const { pisos, tipos } = await catalogos();
    if (!pisos.some((p) => p.id === pisoId)) v.error('pisoId', 'El piso no existe');
    if (!tipos.some((t) => t.id === tipoId)) v.error('tipoId', 'El tipo de habitación no existe');
    v.verificar();
    return { numero, pisoId, tipoId };
}

async function crear(datos, ctx) {
    const hab = await validarHabitacion(datos);
    const { id, evento } = await transaccion(async (conn) => {
        if (await Habitacion.porNumero(hab.numero, conn)) throw HttpError.conflict(`Ya existe la habitación ${hab.numero}`);
        const nuevoId = await Habitacion.crear(conn, hab);
        const ev = await auditoria.registrar(conn, ctx, {
            accion: 'crear', entidad: 'habitacion', entidadId: nuevoId, descripcion: `Se creó la habitación ${hab.numero}`, detalle: hab,
        });
        return { id: nuevoId, evento: ev };
    });
    const habitacion = await obtener(id);
    realtime.emitir('catalogo-cambiado', {});
    auditoria.publicar(evento);
    return habitacion;
}

async function actualizar(idTexto, datos, ctx) {
    const id = idDeRuta(idTexto);
    const cambios = await validarHabitacion(datos);
    const evento = await transaccion(async (conn) => {
        const [actual] = await Habitacion.bloquear(conn, [id]);
        if (!actual) throw HttpError.notFound(`La habitación ${id} no existe`);
        const otra = await Habitacion.porNumero(cambios.numero, conn);
        if (otra && otra.id !== id) throw HttpError.conflict(`Ya existe la habitación ${cambios.numero}`);
        await Habitacion.actualizar(conn, id, cambios);
        return auditoria.registrar(conn, ctx, {
            accion: 'editar', entidad: 'habitacion', entidadId: id, descripcion: `Se editó la habitación ${actual.numero}`,
            detalle: { antes: { numero: actual.numero, pisoId: actual.pisoId, tipoId: actual.tipoId }, despues: cambios },
        });
    });
    const habitacion = await obtener(id);
    realtime.emitir('catalogo-cambiado', {});
    auditoria.publicar(evento);
    return habitacion;
}

module.exports = {
    ESTADOS, ACCIONES, listar, obtener, obtenerOFallar, obtenerVarias, buscarPorNumero,
    catalogos, disponibles, cambiarEstado, crear, actualizar,
};
