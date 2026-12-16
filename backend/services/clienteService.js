const { pool, transaccion } = require('../config/db');
const Cliente = require('../models/Cliente');
const Reserva = require('../models/Reserva');
const Usuario = require('../models/Usuario');
const auditoria = require('./auditoriaService');
const realtime = require('./realtime');
const HttpError = require('../utils/HttpError');
const { Validador, texto, esCorreo, esCedula, idDeRuta } = require('../utils/validar');

const MIN_MOTIVO = 10;

//compara sin tildes ni mayusculas
const normalizar = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

const esTelefono = (t) => /^\d{7,15}$/.test(t);

function validar(datos) {
    const d = datos || {};
    const cliente = {
        cedula: texto(d.cedula), nombre: texto(d.nombre).replace(/\s+/g, ' '),
        correo: texto(d.correo).toLowerCase(), telefono: texto(d.telefono),
    };
    const v = new Validador();
    if (!esCedula(cliente.cedula)) v.error('cedula', 'La cédula debe tener 10 dígitos.');
    if (cliente.nombre.length < 3 || cliente.nombre.length > 100) v.error('nombre', 'El nombre debe tener entre 3 y 100 caracteres');
    if (!esCorreo(cliente.correo) || cliente.correo.length > 100) v.error('correo', 'Ingrese un correo válido de hasta 100 caracteres');
    if (cliente.telefono && !esTelefono(cliente.telefono)) v.error('telefono', 'El teléfono debe tener entre 7 y 15 dígitos');
    v.verificar('Revise los datos del cliente');
    return cliente;
}

//correo usado por otro cliente
async function verificarCorreoLibre(db, correo, idPropio) {
    const otro = await Cliente.porCorreo(correo, db);
    if (otro && otro.id !== idPropio) {
        throw HttpError.conflict(`El correo ${correo} ya pertenece al cliente ${otro.nombre}`);
    }
}

async function listar({ q, cedula } = {}) {
    if (cedula) {
        const c = await Cliente.porCedula(texto(cedula));
        return c ? [c] : [];
    }
    return Cliente.listar(texto(q));
}

async function buscarParaReserva(q) {
    const consulta = texto(q).slice(0, 100);
    if (consulta.length < 2) throw HttpError.badRequest('Escribe al menos 2 caracteres para buscar clientes');

    const [clientes, cuentas] = await Promise.all([
        Cliente.listar(consulta),
        Usuario.buscarClientesSinFicha(consulta),
    ]);
    const resultados = [
        ...clientes.slice(0, 40).map((cliente) => ({ ...cliente, soloCuenta: false })),
        ...cuentas.map((cuenta) => ({
            id: null,
            usuarioId: cuenta.id,
            cedula: '',
            nombre: cuenta.nombre,
            correo: cuenta.correo,
            telefono: '',
            reservas: 0,
            activo: cuenta.activo,
            cuenta: cuenta.usaGoogle || cuenta.creadoConGoogle ? 'google' : 'correo',
            vinculado: true,
            soloCuenta: true,
        })),
    ];
    return resultados.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).slice(0, 50);
}

//cliente con historial
async function obtener(idTexto) {
    const id = idDeRuta(idTexto, 'id del cliente');
    const cliente = await Cliente.porId(id);
    if (!cliente) throw HttpError.notFound(`El cliente ${id} no existe`);
    const reservas = await Reserva.listar({ clienteId: id });
    return { ...cliente, reservas };
}

async function crear(datos, ctx) {
    const cliente = validar(datos);
    const id = await transaccion(async (conn) => {
        if (await Cliente.porCedula(cliente.cedula, conn)) throw HttpError.conflict(`Ya existe un cliente con la cédula ${cliente.cedula}`);
        await verificarCorreoLibre(conn, cliente.correo);
        const nuevoId = await Cliente.crear(conn, cliente);
        await auditoria.registrar(conn, ctx, {
            accion: 'crear', entidad: 'cliente', entidadId: nuevoId, descripcion: `Se registró el cliente ${cliente.nombre}`,
        });
        return nuevoId;
    });
    return Cliente.porId(id);
}

//edicion desde la pantalla Clientes
async function actualizar(idTexto, datos, ctx) {
    const id = idDeRuta(idTexto, 'id del cliente');
    const nuevos = validar(datos);
    const motivo = texto(datos && datos.motivo).slice(0, 200);
    const esAdmin = ctx.usuario.rol === 'admin';

    const { evento, sensible } = await transaccion(async (conn) => {
        await Cliente.bloquear(conn, id);
        const actual = await Cliente.porId(id, conn);
        if (!actual) throw HttpError.notFound(`El cliente ${id} no existe`);

        const campos = [];
        if (nuevos.cedula !== actual.cedula) campos.push('cedula');
        if (nuevos.nombre !== actual.nombre) campos.push('nombre');
        if (nuevos.correo !== actual.correo.toLowerCase()) campos.push('correo');
        if (nuevos.telefono !== actual.telefono) campos.push('telefono');
        if (campos.length === 0) throw HttpError.badRequest('No hay cambios para guardar');

        const esSensible = campos.includes('cedula') || campos.includes('nombre');
        if (esSensible && motivo.length < MIN_MOTIVO) {
            throw HttpError.badRequest(`Indique el motivo del cambio (mínimo ${MIN_MOTIVO} caracteres)`, [
                { campo: 'motivo', mensaje: 'El motivo es obligatorio al cambiar la cédula o el nombre' },
            ]);
        }
        //correo atado a cuenta Google
        if (campos.includes('correo') && actual.vinculado) {
            throw HttpError.conflict('El correo está vinculado a la cuenta en línea del cliente y no se puede cambiar');
        }
        if (campos.includes('cedula')) {
            const otro = await Cliente.porCedula(nuevos.cedula, conn);
            if (otro) throw HttpError.conflict(`La cédula ${nuevos.cedula} ya pertenece al cliente ${otro.nombre}`);
        }
        if (campos.includes('correo')) await verificarCorreoLibre(conn, nuevos.correo, id);

        await Cliente.actualizar(conn, id, nuevos);
        const antes = { cedula: actual.cedula, nombre: actual.nombre, correo: actual.correo, telefono: actual.telefono };
        //recepcion notifica al admin
        const notificar = esSensible && !esAdmin;
        const ev = await auditoria.registrar(conn, ctx, {
            accion: notificar ? 'editar_sensible' : 'editar', entidad: 'cliente', entidadId: id,
            descripcion: notificar
                ? `${ctx.usuario.nombre} cambió ${campos.filter((c) => c === 'cedula' || c === 'nombre').join(' y ')} del cliente ${actual.nombre}`
                : `Se editaron los datos del cliente ${actual.nombre}`,
            detalle: { campos, antes, despues: nuevos, motivo: motivo || null },
        });
        return { evento: ev, sensible: notificar };
    });

    if (sensible) realtime.emitirARol('admin', 'cambio-sensible', { id: evento.id, descripcion: evento.descripcion, usuario: evento.usuario });
    //refrescar nombres en paneles
    realtime.emitir('catalogo-cambiado', {});
    return Cliente.porId(id);
}

//borrado de una ficha sin historial de reservas; solo admins
async function eliminar(idTexto, ctx) {
    const id = idDeRuta(idTexto, 'id del cliente');
    if (ctx.usuario.rol !== 'admin') throw HttpError.forbidden();

    const resultado = await transaccion(async (conn) => {
        await Cliente.bloquear(conn, id);
        const actual = await Cliente.porId(id, conn);
        if (!actual) throw HttpError.notFound(`El cliente ${id} no existe`);
        if (await Reserva.bloquearPorCliente(id, conn)) {
            throw HttpError.conflict(
                'No se puede eliminar un cliente con historial de reservas; conserva sus registros para la trazabilidad.',
                { codigo: 'CLIENTE_CON_HISTORIAL' },
            );
        }

        const cuenta = await Usuario.porCorreoConHash(actual.correo, conn);
        const cuentaCliente = cuenta && cuenta.rol === 'cliente' ? cuenta : null;
        if (cuentaCliente) await Usuario.eliminar(conn, cuentaCliente.id);
        await Cliente.eliminar(conn, id);
        await auditoria.registrar(conn, ctx, {
            accion: 'eliminar', entidad: 'cliente', entidadId: id,
            descripcion: `Se eliminó la ficha del cliente ${actual.nombre}`,
            detalle: { cedula: actual.cedula, correo: actual.correo, cuentaEnLineaEliminada: !!cuentaCliente },
        });
        return {
            cliente: actual,
            cuentaEliminada: !!cuentaCliente,
            cuentaUsuarioId: cuentaCliente ? cuentaCliente.id : null,
        };
    });

    if (resultado.cuentaUsuarioId) realtime.desconectarUsuario(resultado.cuentaUsuarioId);
    realtime.emitir('catalogo-cambiado', {});
    return { message: `Cliente ${resultado.cliente.nombre} eliminado`, cuentaEliminada: resultado.cuentaEliminada };
}

//perfil del cliente Google
async function perfil(usuario) {
    return Cliente.porCorreo(usuario.correo);
}

//cliente solo cambia telefono
async function actualizarPerfil(datos, ctx) {
    const d = datos || {};
    const permitidos = ['telefono'];
    const extra = Object.keys(d).filter((k) => !permitidos.includes(k));
    if (extra.length) {
        throw HttpError.badRequest('Solo puedes cambiar tu teléfono. Para corregir la cédula o el nombre acércate a recepción.');
    }
    const telefono = texto(d.telefono);
    if (telefono && !esTelefono(telefono)) {
        throw HttpError.badRequest('El teléfono debe tener entre 7 y 15 dígitos', [{ campo: 'telefono', mensaje: 'Entre 7 y 15 dígitos' }]);
    }
    const actual = await perfil(ctx.usuario);
    if (!actual) throw HttpError.notFound('Aún no tienes perfil: se crea con tu primera reserva');
    if (actual.telefono === telefono) return actual;

    await transaccion(async (conn) => {
        await Cliente.actualizarTelefono(conn, actual.id, telefono);
        await auditoria.registrar(conn, ctx, {
            accion: 'editar', entidad: 'cliente', entidadId: actual.id,
            descripcion: `${actual.nombre} actualizó su teléfono`,
            detalle: { campos: ['telefono'], antes: { telefono: actual.telefono }, despues: { telefono } },
        });
    });
    return Cliente.porId(actual.id, pool);
}

module.exports = { listar, buscarParaReserva, obtener, crear, actualizar, eliminar, perfil, actualizarPerfil, normalizar };
