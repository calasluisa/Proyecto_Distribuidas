const { transaccion } = require('../config/db');
const Reserva = require('../models/Reserva');
const Cliente = require('../models/Cliente');
const Usuario = require('../models/Usuario');
const Habitacion = require('../models/Habitacion');
const lockService = require('./lockService');
const habitacionService = require('./habitacionService');
const auditoria = require('./auditoriaService');
const realtime = require('./realtime');
const HttpError = require('../utils/HttpError');
const { Validador, texto, esEntero, esCorreo, esCedula, idDeRuta } = require('../utils/validar');
const { hoy, esFecha, noches } = require('../utils/fechas');
const logger = require('../logger').modulo('reservas');

const MAX_NOCHES = 60;
const MAX_HABITACIONES = 5;
const ESTADOS = ['activa', 'en_curso', 'finalizada', 'cancelada'];
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

//validar datos de reserva
function validar(datos) {
    const d = datos || {};
    const v = new Validador();

    let ids = Array.isArray(d.habitacionIds) ? d.habitacionIds : (d.habitacionId !== undefined ? [d.habitacionId] : []);
    if (ids.length === 0) v.error('habitacionIds', 'Indique al menos una habitación');
    else if (!ids.every(esEntero)) v.error('habitacionIds', 'Las habitaciones deben ser ids enteros');
    else if (ids.length > MAX_HABITACIONES) v.error('habitacionIds', `Máximo ${MAX_HABITACIONES} habitaciones por reserva`);
    ids = [...new Set(ids)];

    const c = d.cliente || {};
    const cliente = { cedula: texto(c.cedula), nombre: texto(c.nombre), correo: texto(c.correo).toLowerCase(), telefono: texto(c.telefono) };
    if (!esCedula(cliente.cedula)) v.error('cliente.cedula', 'La cédula debe tener 10 dígitos.');
    if (cliente.nombre.length < 3 || cliente.nombre.length > 100) v.error('cliente.nombre', 'Ingrese el nombre completo del cliente (3 a 100 caracteres)');
    if (!esCorreo(cliente.correo) || cliente.correo.length > 100) {
        v.error('cliente.correo', 'Ingrese un correo válido de hasta 100 caracteres');
    }
    if (cliente.telefono && !/^\d{7,15}$/.test(cliente.telefono)) v.error('cliente.telefono', 'El teléfono debe tener entre 7 y 15 dígitos');

    const { fechaEntrada, fechaSalida } = d;
    if (!esFecha(fechaEntrada)) v.error('fechaEntrada', 'La fecha de entrada debe tener formato AAAA-MM-DD');
    if (!esFecha(fechaSalida)) v.error('fechaSalida', 'La fecha de salida debe tener formato AAAA-MM-DD');
    if (esFecha(fechaEntrada) && esFecha(fechaSalida)) {
        if (fechaEntrada < hoy()) v.error('fechaEntrada', 'La fecha de entrada no puede ser anterior a hoy');
        if (fechaSalida <= fechaEntrada) v.error('fechaSalida', 'La fecha de salida debe ser posterior a la de entrada');
        else if (noches(fechaEntrada, fechaSalida) > MAX_NOCHES) v.error('fechaSalida', `La estadía máxima es de ${MAX_NOCHES} noches`);
    }
    v.verificar('Revise los datos de la reserva');
    return { habitacionIds: ids, cliente, fechaEntrada, fechaSalida };
}

//compara sin tildes ni mayusculas
const normalizar = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

//campos distintos al registrado
function diferencias(registrado, nuevo) {
    const campos = [];
    if (normalizar(registrado.nombre) !== normalizar(nuevo.nombre)) campos.push('nombre');
    if (normalizar(registrado.correo) !== normalizar(nuevo.correo)) campos.push('correo');
    if (nuevo.telefono && nuevo.telefono !== registrado.telefono) campos.push('telefono');
    return campos;
}

//perfil fijo del cliente Google
async function resolverPerfil(conn, cliente, ctx) {
    const { usuario } = ctx;
    const perfil = await Cliente.porCorreo(usuario.correo, conn);
    if (perfil) {
        if (cliente.cedula !== perfil.cedula || normalizar(cliente.nombre) !== normalizar(perfil.nombre)) {
            throw HttpError.conflict(
                'Tu cédula y tu nombre ya están registrados en tu perfil y no se pueden cambiar. Para corregirlos acércate a recepción.',
                { codigo: 'PERFIL_FIJO' });
        }
        if (cliente.telefono && cliente.telefono !== perfil.telefono) {
            await Cliente.actualizarTelefono(conn, perfil.id, cliente.telefono);
            await auditoria.registrar(conn, ctx, {
                accion: 'editar', entidad: 'cliente', entidadId: perfil.id,
                descripcion: `${perfil.nombre} actualizó su teléfono al reservar`,
                detalle: { campos: ['telefono'], antes: { telefono: perfil.telefono }, despues: { telefono: cliente.telefono } },
            });
        }
        return perfil.id;
    }
    //primera reserva crea el perfil
    if (await Cliente.porCedula(cliente.cedula, conn)) {
        throw HttpError.conflict('Esta cédula ya está registrada en el hotel. Acércate a recepción para vincularla a tu cuenta.');
    }
    return Cliente.crear(conn, { ...cliente, correo: usuario.correo });
}

//cliente existente nunca se modifica
async function resolverCliente(conn, cliente, ctx) {
    if (ctx.usuario.rol === 'cliente') return resolverPerfil(conn, cliente, ctx);

    const existente = await Cliente.porCedula(cliente.cedula, conn);
    if (!existente) {
        const otro = await Cliente.porCorreo(cliente.correo, conn);
        if (otro) {
            throw HttpError.conflict(`El correo ${cliente.correo} ya pertenece al cliente ${otro.nombre}`);
        }
        const cuenta = await Usuario.porCorreoConHash(cliente.correo, conn);
        if (cuenta) {
            if (cuenta.rol !== 'cliente') {
                throw HttpError.conflict('El correo pertenece a una cuenta del personal; ingresa el correo del cliente.');
            }
            if (normalizar(cuenta.nombre) !== normalizar(cliente.nombre)) {
                throw HttpError.conflict('El nombre no coincide con la cuenta del cliente seleccionada.');
            }
            cliente.nombre = cuenta.nombre;
            cliente.correo = cuenta.correo;
        }
        return Cliente.crear(conn, cliente);
    }

    const campos = diferencias(existente, cliente);
    if (campos.length) {
        throw HttpError.conflict(`La cédula ${cliente.cedula} ya está registrada a nombre de ${existente.nombre}`, {
            codigo: 'CLIENTE_EXISTENTE',
            datos: {
                diferencias: campos,
                registrado: { nombre: existente.nombre, correo: existente.correo, telefono: existente.telefono },
            },
        });
    }
    return existente.id;
}

//crear reserva (transaccion)
async function crear(datos, ctx) {
    const { usuario } = ctx;
    const entrada = usuario.rol === 'cliente'
        ? { ...datos, cliente: { ...(datos && datos.cliente), correo: usuario.correo } }
        : datos;
    const { habitacionIds, cliente, fechaEntrada, fechaSalida } = validar(entrada);

    //apartada por otro usuario
    for (const id of habitacionIds) {
        const b = lockService.obtener(id);
        if (b && b.usuarioId !== usuario.id) {
            throw HttpError.conflict(`La habitación está siendo reservada por ${b.usuario} en este momento`);
        }
    }

    const n = noches(fechaEntrada, fechaSalida);

    //ve reservas ya confirmadas
    const { reservaId, evento } = await transaccion(async (conn) => {
        //1) bloquear habitaciones
        const habs = await Habitacion.bloquear(conn, habitacionIds);
        if (habs.length !== habitacionIds.length) {
            const faltan = habitacionIds.filter((id) => !habs.some((h) => h.id === id));
            throw HttpError.notFound(`No existe la habitación con id ${faltan.join(', ')}`);
        }
        const enMant = habs.find((h) => h.estadoFisico === 'mantenimiento');
        if (enMant) throw HttpError.conflict(`La habitación ${enMant.numero} está en mantenimiento`);

        if (Number(process.env.DEMORA_TX_MS) > 0) await esperar(Number(process.env.DEMORA_TX_MS));

        //2) revisar choque de fechas
        const choque = await Reserva.buscarSolapamiento(conn, habitacionIds, fechaEntrada, fechaSalida);
        if (choque) {
            throw HttpError.conflict(
                `La habitación ${choque.habitacion} ya está reservada del ${choque.fechaEntrada} al ${choque.fechaSalida}`);
        }

        //3) guardar todo
        const clienteId = await resolverCliente(conn, cliente, ctx);
        const detalle = habs.map((h) => ({ habitacionId: h.id, numero: h.numero, precioNoche: h.precioBase, subtotal: h.precioBase * n }));
        const total = detalle.reduce((s, x) => s + x.subtotal, 0);
        const id = await Reserva.crear(conn, {
            clienteId, fechaEntrada, fechaSalida, total, usuarioId: usuario.id, creadoPor: usuario.nombre,
        });
        for (const x of detalle) {
            await Reserva.agregarHabitacion(conn, { reservaId: id, habitacionId: x.habitacionId, precioNoche: x.precioNoche, subtotal: x.subtotal });
        }
        const ev = await auditoria.registrar(conn, ctx, {
            accion: 'crear', entidad: 'reserva', entidadId: id,
            descripcion: `Reserva #${id}: habitación ${detalle.map((x) => x.numero).join(', ')}, ${cliente.nombre}, del ${fechaEntrada} al ${fechaSalida}`,
            detalle: { clienteId, cedula: cliente.cedula, fechaEntrada, fechaSalida, noches: n, total, habitaciones: detalle },
        });
        return { reservaId: id, evento: ev };
    }, { aislamiento: 'READ COMMITTED' });

    //4) liberar y avisar
    for (const id of habitacionIds) {
        if (lockService.liberar(id, usuario.id)) realtime.emitir('habitacion-desbloqueada', { habitacionId: id });
    }
    const [reserva, habitaciones] = await Promise.all([Reserva.porId(reservaId), habitacionService.obtenerVarias(habitacionIds)]);
    realtime.emitir('reserva-creada', { reserva, habitaciones, por: usuario.nombre, porId: usuario.id });
    auditoria.publicar(evento);
    logger.debug('Reserva confirmada', { reservaId, total: reserva.total, requestId: ctx.requestId });
    return { reserva, habitaciones };
}

async function cancelar(idTexto, motivo, ctx) {
    const reservaId = typeof idTexto === 'number' ? idTexto : idDeRuta(idTexto, 'id de la reserva');
    const nota = texto(motivo).slice(0, 150);

    const { previa, evento } = await transaccion(async (conn) => {
        const fila = await Reserva.bloquear(conn, reservaId);
        if (!fila) throw HttpError.notFound(`La reserva #${reservaId} no existe`);
        const r = await Reserva.porId(reservaId, conn);
        if (ctx.usuario.rol === 'cliente' && r.correo.toLowerCase() !== ctx.usuario.correo.toLowerCase()) {
            throw HttpError.notFound(`La reserva #${reservaId} no existe`);
        }
        if (fila.estado !== 'activa') throw HttpError.conflict(`Solo se pueden cancelar reservas activas (esta está ${fila.estado})`);
        await Reserva.cambiarEstado(conn, reservaId, 'cancelada');
        const ev = await auditoria.registrar(conn, ctx, {
            accion: 'cancelar', entidad: 'reserva', entidadId: reservaId,
            descripcion: `Reserva #${reservaId} cancelada (habitación ${r.habitaciones.map((h) => h.numero).join(', ')}, ${r.cliente})`,
            detalle: { motivo: nota || null, estadoAnterior: fila.estado },
        });
        return { previa: r, evento: ev };
    });

    const ids = previa.habitaciones.map((h) => h.id);
    const [reserva, habitaciones] = await Promise.all([Reserva.porId(reservaId), habitacionService.obtenerVarias(ids)]);
    realtime.emitir('reserva-cancelada', { reserva, habitaciones, por: ctx.usuario.nombre, porId: ctx.usuario.id });
    auditoria.publicar(evento);
    return { reserva, habitaciones };
}

async function obtener(idTexto, usuario) {
    const reserva = await Reserva.porId(idDeRuta(idTexto, 'id de la reserva'));
    if (!reserva) throw HttpError.notFound(`La reserva #${idTexto} no existe`);
    if (usuario && usuario.rol === 'cliente' && reserva.correo.toLowerCase() !== usuario.correo.toLowerCase()) {
        throw HttpError.notFound(`La reserva #${idTexto} no existe`);
    }
    return reserva;
}

//listado con filtros
async function listar(q = {}, usuario) {
    const v = new Validador();
    const estado = q.estado ? String(q.estado).split(',') : undefined;
    if (estado && !estado.every((e) => ESTADOS.includes(e))) v.error('estado', `Estado inválido. Use: ${ESTADOS.join(', ')}`);
    if (q.desde && !esFecha(q.desde)) v.error('desde', 'La fecha "desde" debe tener formato AAAA-MM-DD');
    if (q.hasta && !esFecha(q.hasta)) v.error('hasta', 'La fecha "hasta" debe tener formato AAAA-MM-DD');
    v.verificar();
    return Reserva.listar({
        estado, desde: q.desde, hasta: q.hasta,
        clienteId: q.clienteId ? idDeRuta(q.clienteId, 'clienteId') : undefined,
        habitacionId: q.habitacionId ? idDeRuta(q.habitacionId, 'habitacionId') : undefined,
        correo: usuario && usuario.rol === 'cliente' ? usuario.correo : undefined,
    });
}

module.exports = {
    crear, cancelar, obtener, listar,
    listarVigentes: (usuario) => Reserva.vigentes(usuario && usuario.rol === 'cliente' ? usuario.correo : undefined),
    validar, resolverCliente,
};
