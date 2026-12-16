const authService = require('../services/authService');
const googleOAuth = require('../services/googleOAuth');
const HttpError = require('../utils/HttpError');
const contexto = require('../utils/contexto');

//POST /api/auth/login
async function login(req, res) {
    const resultado = await authService.login(req.body, contexto(req));
    res.json({ message: 'Inicio de sesión exitoso', ...resultado });
}

//POST /api/auth/registro
async function registro(req, res) {
    const resultado = await authService.registrar(req.body, contexto(req));
    res.status(201).json({ message: 'Cuenta creada', ...resultado });
}

//PUT /api/auth/contrasena
async function establecerContrasena(req, res) {
    res.json(await authService.establecerContrasena(req.body, contexto(req)));
}

//GET /api/auth/perfil
function perfil(req, res) {
    res.json(req.usuario);
}

function iniciarGoogle(req, res, next) {
    try {
        res.redirect(googleOAuth.iniciar(req, res));
    } catch (err) {
        next(err);
    }
}

async function callbackGoogle(req, res, next) {
    try {
        const { verifier, acceso } = googleOAuth.validarEstado(req, res, req.query.state);
        if (req.query.error) {
            return res.redirect(googleOAuth.redireccionFrontend({ error: 'cancelled' }));
        }
        if (typeof req.query.code !== 'string' || !req.query.code) {
            throw HttpError.badRequest('Google no devolvió un código de autenticación.');
        }

        const perfilGoogle = await googleOAuth.obtenerPerfil(req.query.code, verifier);
        const sesion = await authService.loginGoogle(perfilGoogle, contexto(req), acceso);
        const ticket = authService.crearTicketGoogle(sesion);
        return res.redirect(googleOAuth.redireccionFrontend({ ticket }));
    } catch (err) {
        if (err instanceof HttpError) {
            return res.redirect(googleOAuth.redireccionFrontend({ error: err.status === 403 ? 'acceso' : 'failed' }));
        }
        return next(err);
    }
}

function intercambiarTicketGoogle(req, res) {
    res.json(authService.consumirTicketGoogle(req.body && req.body.ticket));
}

module.exports = { login, registro, establecerContrasena, perfil, iniciarGoogle, callbackGoogle, intercambiarTicketGoogle };
