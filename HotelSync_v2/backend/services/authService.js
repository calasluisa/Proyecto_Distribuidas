const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const Usuario = require('../models/Usuario');
const auditoria = require('./auditoriaService');
const HttpError = require('../utils/HttpError');
const { Validador, texto } = require('../utils/validar');
const logger = require('../logger').modulo('auth');

const secreto = () => {
    if (!process.env.JWT_SECRET) throw new Error('Falta JWT_SECRET en el archivo .env');
    return process.env.JWT_SECRET;
};

const publico = (u) => ({ id: u.id, nombre: u.nombre, correo: u.correo, rol: u.rol });

//firma el token
function firmar(usuario) {
    return jwt.sign({ id: usuario.id, nombre: usuario.nombre, rol: usuario.rol }, secreto(), {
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
    const valido = usuario && usuario.activo && await bcrypt.compare(contrasena, usuario.passwordHash);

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
    return publico(usuario);
}

module.exports = { login, usuarioDeToken, firmar };
