const crypto = require('crypto');
const HttpError = require('../utils/HttpError');

const COOKIE_ESTADO = 'hotelsync_google_oauth';
const URL_AUTORIZACION = 'https://accounts.google.com/o/oauth2/v2/auth';
const URL_TOKEN = 'https://oauth2.googleapis.com/token';
const URL_PERFIL = 'https://openidconnect.googleapis.com/v1/userinfo';
const ACCESOS = ['cliente', 'personal'];

function configuracion() {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    if (!clientId || !clientSecret) throw new Error('Falta configurar Google OAuth en backend/.env');
    return {
        clientId,
        clientSecret,
        redirectUri: process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/auth/google/callback',
    };
}

function cookieSegura(req) {
    return process.env.NODE_ENV === 'production' || req.secure ? '; Secure' : '';
}

function iniciar(req, res) {
    const { clientId, redirectUri } = configuracion();
    const acceso = req.query.acceso || 'cliente';
    if (!ACCESOS.includes(acceso)) throw HttpError.badRequest('El acceso debe ser cliente o personal.');
    const state = crypto.randomBytes(32).toString('base64url');
    const verifier = crypto.randomBytes(32).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');

    res.setHeader(
        'Set-Cookie',
        `${COOKIE_ESTADO}=${state}.${verifier}.${acceso}; Path=/auth/google/callback; HttpOnly; SameSite=Lax; Max-Age=300${cookieSegura(req)}`
    );

    const url = new URL(URL_AUTORIZACION);
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'openid email profile');
    url.searchParams.set('state', state);
    url.searchParams.set('code_challenge', challenge);
    url.searchParams.set('code_challenge_method', 'S256');
    url.searchParams.set('prompt', 'select_account');
    return url.toString();
}

function limpiarCookie(req, res) {
    res.setHeader(
        'Set-Cookie',
        `${COOKIE_ESTADO}=; Path=/auth/google/callback; HttpOnly; SameSite=Lax; Max-Age=0${cookieSegura(req)}`
    );
}

function validarEstado(req, res, state) {
    const cookies = (req.headers.cookie || '').split(';');
    const cookie = cookies
        .map((parte) => parte.trim())
        .find((parte) => parte.startsWith(`${COOKIE_ESTADO}=`));
    const valor = cookie ? cookie.slice(COOKIE_ESTADO.length + 1) : '';
    const [guardado, verifier, acceso] = valor.split('.');

    limpiarCookie(req, res);
    if (typeof state !== 'string' || !guardado || !verifier || !ACCESOS.includes(acceso)) {
        throw HttpError.unauthorized('No se pudo validar el inicio de sesión con Google.');
    }

    const estadoRecibido = Buffer.from(state);
    const estadoGuardado = Buffer.from(guardado);
    if (estadoRecibido.length !== estadoGuardado.length ||
        !crypto.timingSafeEqual(estadoRecibido, estadoGuardado)) {
        throw HttpError.unauthorized('No se pudo validar el inicio de sesión con Google.');
    }
    return { verifier, acceso };
}

async function obtenerPerfil(code, verifier) {
    const { clientId, clientSecret, redirectUri } = configuracion();
    const respuestaToken = await fetch(URL_TOKEN, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            code,
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: redirectUri,
            grant_type: 'authorization_code',
            code_verifier: verifier,
        }),
    });
    if (!respuestaToken.ok) {
        throw HttpError.unauthorized('Google no pudo completar la autenticación.');
    }

    const tokens = await respuestaToken.json();
    if (!tokens.access_token) {
        throw HttpError.unauthorized('Google no pudo completar la autenticación.');
    }

    const respuestaPerfil = await fetch(URL_PERFIL, {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    if (!respuestaPerfil.ok) {
        throw HttpError.unauthorized('No se pudo verificar la cuenta de Google.');
    }

    const perfil = await respuestaPerfil.json();
    if (!perfil.sub || !perfil.email || perfil.email_verified !== true) {
        throw HttpError.unauthorized('Google requiere una cuenta con correo verificado.');
    }
    return { email: perfil.email, email_verified: perfil.email_verified };
}

function redireccionFrontend({ ticket, error } = {}) {
    const url = new URL(process.env.FRONTEND_URL || 'http://localhost:5173');
    url.hash = new URLSearchParams(ticket ? { google_ticket: ticket } : { google_error: error || 'failed' }).toString();
    return url.toString();
}

module.exports = { iniciar, validarEstado, obtenerPerfil, redireccionFrontend };
