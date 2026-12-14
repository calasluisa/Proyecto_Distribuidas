const bcrypt = require('bcryptjs');
const { transaccion } = require('../config/db');
const Usuario = require('../models/Usuario');
const auditoria = require('./auditoriaService');
const realtime = require('./realtime');
const HttpError = require('../utils/HttpError');
const { Validador, texto, esCorreo, idDeRuta } = require('../utils/validar');
const { esContrasenaValida, MENSAJE_CONTRASENA } = require('../utils/validarContrasena');

//el admin solo crea personal
const ROLES = ['admin', 'recepcionista'];
const COSTO_BCRYPT = 10;

function listar(tipo) {
    if (tipo === 'personal') return Usuario.listarPersonal();
    if (tipo === 'clientes') return Usuario.listarClientes();
    if (tipo !== undefined) throw HttpError.badRequest('El tipo debe ser personal o clientes');
    return Usuario.listar();
}

async function obtener(idTexto) {
    const u = await Usuario.porId(idDeRuta(idTexto, 'id del usuario'));
    if (!u) throw HttpError.notFound('El usuario no existe');
    return u;
}

async function crear(datos, ctx) {
    const d = datos || {};
    const nuevo = { nombre: texto(d.nombre), correo: texto(d.correo).toLowerCase(), rol: d.rol || 'recepcionista' };
    const v = new Validador();
    if (nuevo.nombre.length < 3 || nuevo.nombre.length > 100) v.error('nombre', 'El nombre debe tener entre 3 y 100 caracteres');
    if (!esCorreo(nuevo.correo) || nuevo.correo.length > 100) v.error('correo', 'Ingrese un correo válido de hasta 100 caracteres');
    if (!ROLES.includes(nuevo.rol)) {
        v.error('rol', 'Solo se crean cuentas de administrador o recepcionista. Los clientes crean su propia cuenta.');
    }
    if (!esContrasenaValida(d.contrasena)) v.error('contrasena', MENSAJE_CONTRASENA);
    v.verificar('Revise los datos del usuario');

    const passwordHash = await bcrypt.hash(d.contrasena, COSTO_BCRYPT);
    const id = await transaccion(async (conn) => {
        const existente = await Usuario.porCorreoConHash(nuevo.correo, conn);
        if (existente && existente.rol === 'cliente') throw HttpError.conflict('Ese correo pertenece a una cuenta de cliente');
        if (existente) throw HttpError.conflict('El correo ya está registrado');
        const nuevoId = await Usuario.crear(conn, { ...nuevo, passwordHash });
        await auditoria.registrar(conn, ctx, {
            accion: 'crear', entidad: 'usuario', entidadId: nuevoId,
            descripcion: `Se registró al usuario ${nuevo.nombre} (${nuevo.rol})`, detalle: { correo: nuevo.correo, rol: nuevo.rol },
        });
        return nuevoId;
    });
    return Usuario.porId(id);
}

//actualiza campos enviados
async function actualizar(idTexto, datos, ctx) {
    const id = idDeRuta(idTexto, 'id del usuario');
    const d = datos || {};
    const previo = await Usuario.porId(id);
    if (!previo) throw HttpError.notFound('El usuario no existe');
    //cliente: solo activar
    if (previo.rol === 'cliente' && Object.keys(d).some((k) => k !== 'activo')) {
        throw HttpError.badRequest('De una cuenta de cliente solo se puede activar o desactivar');
    }
    const cambios = {};
    const v = new Validador();
    if (d.nombre !== undefined) {
        cambios.nombre = texto(d.nombre);
        if (cambios.nombre.length < 3 || cambios.nombre.length > 100) v.error('nombre', 'El nombre debe tener entre 3 y 100 caracteres');
    }
    if (d.correo !== undefined) {
        cambios.correo = texto(d.correo).toLowerCase();
        if (!esCorreo(cambios.correo) || cambios.correo.length > 100) v.error('correo', 'Ingrese un correo válido de hasta 100 caracteres');
    }
    if (d.rol !== undefined) {
        cambios.rol = d.rol;
        if (!ROLES.includes(d.rol)) v.error('rol', 'El rol del personal debe ser admin o recepcionista');
    }
    if (d.activo !== undefined) {
        if (typeof d.activo !== 'boolean') v.error('activo', 'El campo activo debe ser true o false');
        cambios.activo = d.activo ? 1 : 0;
    }
    if (d.contrasena !== undefined && !esContrasenaValida(d.contrasena)) {
        v.error('contrasena', MENSAJE_CONTRASENA);
    }
    if (Object.keys(cambios).length === 0 && d.contrasena === undefined) {
        v.error('body', 'Envíe al menos un campo: nombre, correo, rol, activo o contrasena');
    }
    v.verificar('Revise los datos del usuario');

    //proteger al propio admin
    if (id === ctx.usuario.id && ((cambios.rol !== undefined && cambios.rol !== 'admin') || cambios.activo === 0)) {
        throw HttpError.conflict('No puede quitarse el rol de administrador ni desactivar su propia cuenta');
    }
    if (d.contrasena !== undefined) cambios.passwordHash = await bcrypt.hash(d.contrasena, COSTO_BCRYPT);

    await transaccion(async (conn) => {
        const adminsActivos = await Usuario.bloquearAdminsActivos(conn);
        const actual = await Usuario.porId(id, conn);
        if (!actual) throw HttpError.notFound('El usuario no existe');
        const pierdeAdmin = actual.rol === 'admin' && actual.activo
            && ((cambios.rol !== undefined && cambios.rol !== 'admin') || cambios.activo === 0);
        if (pierdeAdmin && adminsActivos.length <= 1) {
            throw HttpError.conflict('No puede quitarse el rol o desactivar al único administrador activo');
        }
        if (cambios.correo && cambios.correo !== actual.correo) {
            const otro = await Usuario.porCorreoConHash(cambios.correo, conn);
            if (otro && otro.rol === 'cliente') throw HttpError.conflict('Ese correo pertenece a una cuenta de cliente');
            if (otro) throw HttpError.conflict('El correo ya está registrado');
        }
        await Usuario.actualizar(conn, id, cambios);
        const { passwordHash, ...visibles } = cambios;
        await auditoria.registrar(conn, ctx, {
            accion: 'editar', entidad: 'usuario', entidadId: id, descripcion: `Se editó al usuario ${actual.nombre}`,
            detalle: { cambios: visibles, cambioContrasena: !!passwordHash },
        });
    });
    //cerrar sus conexiones
    if (cambios.activo === 0) realtime.desconectarUsuario(id);
    return Usuario.porId(id);
}

//borrado definitivo
async function eliminar(idTexto, ctx) {
    const id = idDeRuta(idTexto, 'id del usuario');
    if (id === ctx.usuario.id) throw HttpError.conflict('No puede eliminar su propia cuenta');

    const eliminado = await transaccion(async (conn) => {
        await Usuario.bloquearAdminsActivos(conn);
        const actual = await Usuario.porId(id, conn);
        if (!actual) throw HttpError.notFound('El usuario no existe');
        if (actual.rol === 'admin') throw HttpError.conflict('No se puede eliminar una cuenta de administrador');
        //sus reservas quedan sin usuario
        await Usuario.eliminar(conn, id);
        await auditoria.registrar(conn, ctx, {
            accion: 'eliminar', entidad: 'usuario', entidadId: id,
            descripcion: `Se eliminó al usuario ${actual.nombre} (${actual.rol})`, detalle: { correo: actual.correo, rol: actual.rol },
        });
        return actual;
    });
    realtime.desconectarUsuario(id);
    return eliminado;
}

module.exports = { ROLES, listar, obtener, crear, actualizar, eliminar };
