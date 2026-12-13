const morgan = require('morgan');
const logger = require('./index').modulo('http');

//tokens propios
morgan.token('id', (req) => req.id);
morgan.token('usuario', (req) => (req.usuario ? req.usuario.correo : '-'));
morgan.token('url-segura', (req, res) => (
    req.path === '/auth/google/callback' ? req.path : req.originalUrl
));

//log de cada peticion
const morganMiddleware = morgan(
    (tokens, req, res) => JSON.stringify({
        metodo: tokens.method(req, res),
        url: tokens['url-segura'](req, res),
        estado: Number(tokens.status(req, res)),
        ms: Number(tokens['response-time'](req, res)),
        usuario: tokens.usuario(req, res),
        ip: req.ip,
        requestId: tokens.id(req, res),
    }),
    {
        stream: {
            write: (linea) => {
                const datos = JSON.parse(linea);
                logger.http(`${datos.metodo} ${datos.url} ${datos.estado} ${datos.ms} ms`, datos);
            },
        },
    }
);

module.exports = morganMiddleware;
