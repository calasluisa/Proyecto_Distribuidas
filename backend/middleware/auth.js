const authService = require('../services/authService');
const HttpError = require('../utils/HttpError');

//exige token Bearer
async function verificarToken(req, res, next) {
    const [tipo, token] = (req.get('Authorization') || '').split(' ');
    if (tipo !== 'Bearer' || !token) throw HttpError.unauthorized('Falta el token de acceso (Authorization: Bearer <token>)');

    req.usuario = await authService.usuarioDeToken(token);
    const rutaContrasena = req.originalUrl.split('?')[0] === '/api/auth/contrasena';
    const puedeConfigurar = req.method === 'PUT' && rutaContrasena;
    if (!req.usuario.contrasenaConfigurada && !puedeConfigurar) {
        throw HttpError.forbidden('Configura tu contraseña antes de usar el sistema.');
    }
    next();
}

//solo roles indicados
function permitirRoles(...roles) {
    return (req, res, next) => {
        if (!req.usuario) throw HttpError.unauthorized();
        if (!roles.includes(req.usuario.rol)) {
            throw HttpError.forbidden(`Esta acción requiere el rol: ${roles.join(' o ')}`);
        }
        next();
    };
}

module.exports = { verificarToken, permitirRoles };
