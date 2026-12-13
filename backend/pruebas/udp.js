const assert = require('assert').strict;
const dgram = require('dgram');
const { iniciarUdp } = require('../udp/udpServer');

function enviar(socket, puerto, texto) {
    return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
            socket.removeListener('message', recibir);
            reject(new Error('El servidor UDP no respondió a tiempo.'));
        }, 2000);
        const recibir = (mensaje) => {
            clearTimeout(timeout);
            try {
                resolve(JSON.parse(mensaje.toString('utf8')));
            } catch (err) {
                reject(err);
            }
        };
        socket.once('message', recibir);
        socket.send(Buffer.from(texto), puerto, '127.0.0.1', (err) => {
            if (err) {
                clearTimeout(timeout);
                socket.removeListener('message', recibir);
                reject(err);
            }
        });
    });
}

async function verificar() {
    const server = iniciarUdp(0, async () => ({ total: 4, disponibles: 3, porTipo: [] }));
    const cliente = dgram.createSocket('udp4');

    try {
        await new Promise((resolve, reject) => {
            server.once('listening', resolve);
            server.once('error', reject);
        });
        assert.equal(server.address().address, '127.0.0.1');
        const puerto = server.address().port;
        const datos = await enviar(cliente, puerto, 'DISPONIBILIDAD');
        assert.deepEqual(datos, { total: 4, disponibles: 3, porTipo: [] });

        const error = await enviar(cliente, puerto, 'OTRA-COSA');
        assert.match(error.error, /DISPONIBILIDAD/);
        console.log('Consulta UDP local de disponibilidad: OK');
    } finally {
        cliente.close();
        await new Promise((resolve) => server.close(resolve));
    }
}

verificar().catch((err) => {
    console.error(err);
    process.exitCode = 1;
});
