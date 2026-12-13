const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { pool, transaccion } = require('../config/db');
const Usuario = require('../models/Usuario');
const Cliente = require('../models/Cliente');
const realtime = require('./realtime');
const auditoria = require('./auditoriaService');
const HttpError = require('../utils/HttpError');
const { Validador, texto, esCorreo } = require('../utils/validar');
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

//cambia con la contraseña
const huella = (hash) => crypto.createHash('sha256').update(String(hash)).digest('base64url').slice(0, 16);

const ACCESOS = ['cliente', 'personal'];
const MENSAJE_ACCESO = {
    cliente: 'Esta cuenta es del personal del hotel. Use el acceso del personal.',
    personal: 'Esta es una cuenta de cliente. Use el acceso de clientes.',
};
const esDelAcceso = (rol, acceso) => (acceso === 'cliente' ? rol === 'cliente' : rol !== 'cliente');

//firma el token
function firmar(usuario, metodoAutenticacion = 'password') {
    const datos = { id: usuario.id, nombre: usuario.nombre, rol: usuario.rol, metodoAutenticacion };
    if (usuario.passwordHash) datos.h = huella(usuario.passwordHash);
    return jwt.sign(datos, secreto(), {
        expiresIn: process.env.JWT_EXPIRA || '8h',
    });
}

async function login(datos, ctx = {}) {
    const correo = texto(datos && datos.correo).toLowerCase();
    const contrasena = typeof (datos && datos.contrasena) === 'string' ? datos.contrasena : '';
    const v = new Validador();
    if (!correo) v.error('correo', 'El correo es obligatorio');
    if (!contrasena) v.error('contrasena', 'La contraseña es obligatoria');
    if (datos && datos.acceso !== undefined && !ACCESOS.includes(datos.acceso)) v.error('acceso', 'El acceso debe ser cliente o personal');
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
    //entrada equivocada
    if (datos.acceso && !esDelAcceso(usuario.rol, datos.acceso)) throw HttpError.forbidden(MENSAJE_ACCESO[datos.acceso]);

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
    //Google solo para clientes
    if (usuario.rol !== 'cliente') {
        await auditoria.registrar(pool, ctx, {
            accion: 'login_google_rechazado', entidad: 'usuario', entidadId: usuario.id,
            descripcion: `Se rechazó Google para la cuenta del personal ${correo}`,
        });
        throw HttpError.forbidden('Las cuentas del personal inician sesión con correo y contraseña.');
    }

    //Google prueba el correo
    let contrasenaAnulada = false;
    if (!creado && usuario.contrasenaConfigurada && !await Usuario.usoGoogle(usuario.id)) {
        const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString('base64url'), 10);
        await Usuario.actualizar(pool, usuario.id, { passwordHash, contrasenaConfigurada: 0 });
        usuario = { ...usuario, passwordHash, contrasenaConfigurada: false };
        contrasenaAnulada = true;
        realtime.desconectarUsuario(usuario.id);
        await auditoria.registrar(pool, { ...ctx, usuario }, {
            accion: 'reclamar_cuenta', entidad: 'usuario', entidadId: usuario.id,
            descripcion: `${correo} confirmó su correo con Google; se anuló la contraseña anterior`,
        });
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

    return { token: firmar(usuario, 'google'), usuario: publico(usuario, 'google'), contrasenaAnulada };
}

//cuenta de cliente sin Google
async function registrar(datos, ctx = {}) {
    const d = datos || {};
    const nombre = texto(d.nombre).replace(/\s+/g, ' ');
    const correo = texto(d.correo).toLowerCase();
    const v = new Validador();
    if (nombre.length < 3 || nombre.length > 100) v.error('nombre', 'El nombre debe tener entre 3 y 100 caracteres');
    if (!esCorreo(correo) || correo.length > 100) v.error('correo', 'Ingrese un correo válido de hasta 100 caracteres');
    if (!esContrasenaValida(d.contrasena)) v.error('contrasena', MENSAJE_CONTRASENA);
    v.verificar('Revise los datos de la cuenta');

    const passwordHash = await bcrypt.hash(d.contrasena, 10);
    const usuario = await transaccion(async (conn) => {
        if (await Usuario.porCorreoConHash(correo, conn)) {
            throw HttpError.conflict('Ya existe una cuenta con ese correo. Inicie sesión o continúe con Google.');
        }
        //no vincular datos ajenos
        if (await Cliente.porCorreo(correo, conn)) {
            throw HttpError.conflict('Este correo ya está registrado en el hotel. Para usarlo, continúe con Google con ese correo o acérquese a recepción.');
        }
        const id = await Usuario.crear(conn, { nombre, correo, passwordHash, rol: 'cliente', contrasenaConfigurada: 1 });
        const nuevo = { id, nombre, correo, rol: 'cliente', contrasenaConfigurada: true, passwordHash };
        await auditoria.registrar(conn, { ...ctx, usuario: nuevo }, {
            accion: 'registro_cliente', entidad: 'usuario', entidadId: id, descripcion: `${correo} creó su cuenta de cliente`,
        });
        return nuevo;
    });
    return { token: firmar(usuario), usuario: publico(usuario) };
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
        return { ...usuario, passwordHash, contrasenaConfigurada: true };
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
    //contraseña cambio despues
    if (datos.h && huella(await Usuario.hashDe(usuario.id)) !== datos.h) {
        throw HttpError.unauthorized('La sesión ya no es válida, inicie sesión de nuevo');
    }
    const metodoAutenticacion = datos.metodoAutenticacion === 'google'
        || (usuario.rol === 'cliente' && !usuario.contrasenaConfigurada)
        ? 'google'
        : 'password';
    return publico(usuario, metodoAutenticacion);
}

module.exports = {
    login, loginGoogle, registrar, establecerContrasena, crearTicketGoogle, consumirTicketGoogle, usuarioDeToken, firmar,
};
