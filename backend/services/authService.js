const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { pool, transaccion } = require('../config/db');
const Usuario = require('../models/Usuario');
const auditoria = require('./auditoriaService');
const HttpError = require('../utils/HttpError');
const { Validador, texto } = require('../utils/validar');
const { esContrasenaValida, MENSAJE_CONTRASENA } = require('../utils/validarContrasena');
const logger = require('../logger').modulo('auth');

const ticketsGoogle = new Map();
const VIDA_TICKET_GOOGLE_MS = 2 * 60 * 1000;

const secreto = () => {
    if (!process.env.JWT_SECRET) throw new Error('Falta JWT_SECRET en el archivo .env');
    return process.env.JWT_SECRET;
};

const publico = (u, metodoAutenticacion = 'password') => ({
    id: u.id, nombre: u.nombre, correo: u.correo, rol: u.rol,
    metodoAutenticacion, contrasenaConfigurada: !!u.contrasenaConfigurada,
});

//firma el token
function firmar(usuario, metodoAutenticacion = 'password') {
    return jwt.sign({ id: usuario.id, nombre: usuario.nombre, rol: usuario.rol, metodoAutenticacion }, secreto(), {
        expiresIn: process.env.JWT_EXPIRA || '8h',
    });
}

async function login(datos, ctx = {}) {
    const correo = texto(datos && datos.correo).toLowerCase();
    const contrasena = typeof (datos && datos.contrasena) === 'string' ? datos.contrasena : '';
    const v = new Validador();
    if (!correo) v.error('correo', 'El correo es obligatorio');
    if (!contrasena) v.error('contrasena', 'La contraseña es obligatoria');
    v.verificar('Correo y contraseña son obligatorios');

    const usuario = await Usuario.porCorreoConHash(correo);
    const valido = usuario && usuario.activo && usuario.contrasenaConfigurada
        && await bcrypt.compare(contrasena, usuario.passwordHash);

    if (!valido) {
        //mensaje generico
        logger.warn('Intento fallido de inicio de sesión', { correo, ip: ctx.ip, requestId: ctx.requestId });
        await auditoria.registrar(pool, ctx, {
            accion: 'login_fallido', entidad: 'usuario', entidadId: usuario ? usuario.id : null,
            descripcion: `Intento fallido de inicio de sesión (${correo})`,
        });
        throw HttpError.unauthorized('Credenciales inválidas');
    }

    await auditoria.registrar(pool, { ...ctx, usuario }, {
        accion: 'login', entidad: 'usuario', entidadId: usuario.id, descripcion: `${usuario.nombre} inició sesión`,
    });
    return { token: firmar(usuario), usuario: publico(usuario) };
}

async function loginGoogle(perfil, ctx = {}) {
    const correo = texto(perfil && perfil.email).toLowerCase();
    const separador = correo.lastIndexOf('@');
    if (!perfil || perfil.email_verified !== true || separador < 1 || separador === correo.length - 1) {
        throw HttpError.unauthorized('Google requiere una cuenta con correo verificado.');
    }

    let usuario = await Usuario.porCorreoConHash(correo);
    let creado = false;
    if (!usuario) {
        const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString('base64url'), 10);
        try {
            await Usuario.crear(pool, {
                nombre: correo.slice(0, separador),
                correo,
                passwordHash,
                rol: 'cliente',
                contrasenaConfigurada: 0,
            });
            creado = true;
        } catch (err) {
            if (err.code !== 'ER_DUP_ENTRY') throw err;
        }
        usuario = await Usuario.porCorreoConHash(correo);
    }

    if (!usuario || !usuario.activo) {
        throw HttpError.unauthorized('La cuenta no existe o está desactivada.');
    }

    if (creado) {
        await auditoria.registrar(pool, { ...ctx, usuario }, {
            accion: 'usuario_google_creado',
            entidad: 'usuario',
            entidadId: usuario.id,
            descripcion: `Cuenta creada con Google para ${correo}`,
        });
    }
    await auditoria.registrar(pool, { ...ctx, usuario }, {
        accion: 'login_google',
        entidad: 'usuario',
        entidadId: usuario.id,
        descripcion: `${usuario.nombre} inició sesión con Google`,
    });

    return { token: firmar(usuario, 'google'), usuario: publico(usuario, 'google') };
}

async function establecerContrasena(datos, ctx) {
    const d = datos || {};
    const usuarioSesion = ctx.usuario;
    if (!esContrasenaValida(d.contrasenaNueva)) {
        throw HttpError.badRequest(MENSAJE_CONTRASENA);
    }

    const actualizado = await transaccion(async (conn) => {
        const usuario = await Usuario.porCorreoConHash(usuarioSesion.correo, conn);
        if (!usuario || !usuario.activo) throw HttpError.unauthorized('La cuenta no existe o está desactivada.');

        if (usuarioSesion.metodoAutenticacion !== 'google') {
            if (typeof d.contrasenaActual !== 'string'
                || !await bcrypt.compare(d.contrasenaActual, usuario.passwordHash)) {
                throw HttpError.unauthorized('La contraseña actual no es válida.');
            }
            if (await bcrypt.compare(d.contrasenaNueva, usuario.passwordHash)) {
                throw HttpError.badRequest('La nueva contraseña debe ser diferente a la actual.');
            }
        }

        const passwordHash = await bcrypt.hash(d.contrasenaNueva, 10);
        await Usuario.actualizar(conn, usuario.id, { passwordHash, contrasenaConfigurada: 1 });
        await auditoria.registrar(conn, ctx, {
            accion: 'cambiar_contrasena',
            entidad: 'usuario',
            entidadId: usuario.id,
            descripcion: `${usuario.nombre} actualizó su contraseña`,
            detalle: { metodoAutenticacion: usuarioSesion.metodoAutenticacion },
        });
        return { ...usuario, contrasenaConfigurada: true };
    });

    return {
        message: 'Contraseña guardada. Ahora puedes usar tu correo para iniciar sesión sin Google.',
        token: firmar(actualizado, 'password'),
        usuario: publico(actualizado, 'password'),
    };
}

function crearTicketGoogle(sesion) {
    const ahora = Date.now();
    for (const [ticket, dato] of ticketsGoogle) {
        if (dato.expira <= ahora) ticketsGoogle.delete(ticket);
    }
    while (ticketsGoogle.size >= 1000) {
        ticketsGoogle.delete(ticketsGoogle.keys().next().value);
    }

    const ticket = crypto.randomBytes(32).toString('base64url');
    ticketsGoogle.set(ticket, { sesion, expira: ahora + VIDA_TICKET_GOOGLE_MS });
    return ticket;
}

function consumirTicketGoogle(ticket) {
    if (typeof ticket !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(ticket)) {
        throw HttpError.unauthorized('El inicio de sesión con Google expiró. Intenta de nuevo.');
    }
    const dato = ticketsGoogle.get(ticket);
    ticketsGoogle.delete(ticket);
    if (!dato || dato.expira <= Date.now()) {
        throw HttpError.unauthorized('El inicio de sesión con Google expiró. Intenta de nuevo.');
    }
    return dato.sesion;
}

//token valido y usuario activo
async function usuarioDeToken(token) {
    let datos;
    try {
        datos = jwt.verify(token, secreto());
    } catch (err) {
        if (err.name === 'TokenExpiredError') throw HttpError.unauthorized('La sesión expiró, inicie sesión de nuevo');
        throw HttpError.unauthorized('Token inválido');
    }
    const usuario = await Usuario.porId(datos.id);
    if (!usuario || !usuario.activo) throw HttpError.unauthorized('El usuario no existe o está desactivado');
    const metodoAutenticacion = datos.metodoAutenticacion === 'google'
        || (usuario.rol === 'cliente' && !usuario.contrasenaConfigurada)
        ? 'google'
        : 'password';
    return publico(usuario, metodoAutenticacion);
}

module.exports = {
    login, loginGoogle, establecerContrasena, crearTicketGoogle, consumirTicketGoogle, usuarioDeToken, firmar,
};
