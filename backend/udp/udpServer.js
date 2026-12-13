const dgram = require('dgram');
const { disponibilidad } = require('../sockets/publico');
const logger = require('../logger').modulo('udp');

const SOLICITUD = 'DISPONIBILIDAD';
const MAX_ENTRADA_BYTES = 64;
const MAX_RESPUESTA_BYTES = 1200;

function iniciarUdp(puerto, consultarDisponibilidad = disponibilidad) {
    if (!Number.isInteger(puerto) || puerto < 0 || puerto > 65535) {
        throw new RangeError('El puerto UDP debe estar entre 0 y 65535');
    }

    const server = dgram.createSocket('udp4');

    function responder(remote, datos) {
        let payload = Buffer.from(JSON.stringify(datos));
        if (payload.length > MAX_RESPUESTA_BYTES) {
            payload = Buffer.from(JSON.stringify({ error: 'La respuesta excede el tamaño permitido.' }));
        }
        server.send(payload, remote.port, remote.address, (err) => {
            if (err) logger.warn('No se pudo responder la consulta UDP', { error: err.message });
        });
    }

    server.on('message', (mensaje, remote) => {
        if (remote.address !== '127.0.0.1') return;
        if (mensaje.length > MAX_ENTRADA_BYTES || mensaje.toString('utf8').trim() !== SOLICITUD) {
            responder(remote, { error: `Envía el mensaje ${SOLICITUD}.` });
            return;
        }

        Promise.resolve()
            .then(consultarDisponibilidad)
            .then((datos) => responder(remote, datos))
            .catch((err) => {
                logger.error('No se pudo consultar la disponibilidad por UDP', { error: err.message });
                responder(remote, { error: 'No se pudo consultar la disponibilidad.' });
            });
    });

    server.on('error', (err) => logger.error(`Error del servidor UDP: ${err.message}`));
    server.bind(puerto, '127.0.0.1', () => {
        logger.info(`Servicio UDP de disponibilidad escuchando en 127.0.0.1:${server.address().port}`);
    });
    return server;
}

module.exports = { iniciarUdp };
