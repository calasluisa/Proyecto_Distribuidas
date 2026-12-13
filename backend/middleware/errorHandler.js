const HttpError = require('../utils/HttpError');
const logger = require('../logger').modulo('errores');

const TEXTOS = {
    400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found',
    409: 'Conflict', 413: 'Payload Too Large', 500: 'Internal Server Error',
};

//ruta inexistente
function notFound(req, res, next) {
    next(HttpError.notFound(`La ruta ${req.method} ${req.originalUrl} no existe`));
}

//error a codigo HTTP
function clasificar(err) {
    if (err instanceof HttpError) return { status: err.status, message: err.message, detalles: err.detalles, codigo: err.codigo, datos: err.datos };
    if (err.type === 'entity.parse.failed') return { status: 400, message: 'El cuerpo de la petición no es un JSON válido' };
    if (err.type === 'entity.too.large') return { status: 413, message: 'El cuerpo de la petición es demasiado grande' };
    //errores de integridad de MySQL
    if (err.code === 'ER_DUP_ENTRY') return { status: 409, message: 'Ya existe un registro con esos datos' };
    if (err.code === 'ER_NO_REFERENCED_ROW_2') return { status: 400, message: 'Se hace referencia a un registro que no existe' };
    if (err.code === 'ER_CHECK_CONSTRAINT_VIOLATED' || err.code === 'ER_CONSTRAINT_FAILED') {
        return { status: 400, message: 'Los datos no cumplen las reglas de la base de datos' };
    }
    return { status: 500, message: 'Error interno del servidor' };
}

//manejador central de errores
function errorHandler(err, req, res, next) {
    const { status, message, detalles, codigo, datos } = clasificar(err);
    const ruta = req.path === '/auth/google/callback' ? req.path : req.originalUrl;
    const contexto = { requestId: req.id, metodo: req.method, url: ruta, usuario: req.usuario && req.usuario.correo, status };

    //4xx warn, 5xx error
    if (status >= 500) logger.error(err.message, { ...contexto, stack: err.stack, codigo: err.code });
    else logger.warn(message, contexto);

    res.status(status).json({
        status,
        error: TEXTOS[status] || 'Error',
        message,
        ...(detalles ? { detalles } : {}),
        ...(codigo ? { codigo, datos } : {}),
        path: ruta,
        requestId: req.id,
        timestamp: new Date().toISOString(),
    });
}

module.exports = { notFound, errorHandler, clasificar };
