//error con codigo HTTP
class HttpError extends Error {
    constructor(status, message, detalles) {
        super(message);
        this.name = 'HttpError';
        this.status = status;
        if (detalles) this.detalles = detalles;
    }

    static badRequest(msg, detalles) { return new HttpError(400, msg, detalles); }
    static unauthorized(msg = 'No autenticado') { return new HttpError(401, msg); }
    static forbidden(msg = 'No tiene permisos para realizar esta acción') { return new HttpError(403, msg); }
    static notFound(msg = 'Recurso no encontrado') { return new HttpError(404, msg); }
    static conflict(msg) { return new HttpError(409, msg); }
}

module.exports = HttpError;
