// HotelSync v2: servidor
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });
const http = require('http');
const { Server } = require('socket.io');

const logger = require('./logger').modulo('servidor');
const { cerrar: cerrarLogs } = require('./logger');
const app = require('./app');
const { pool } = require('./config/db');
const realtime = require('./services/realtime');
const registrarSockets = require('./sockets/socketHandler');
const { registrarPublico } = require('./sockets/publico');
const { iniciarTcp } = require('./tcp/tcpServer');
const { iniciarUdp } = require('./udp/udpServer');
const ciclo = require('./utils/ciclo');
const { version } = require('./package.json');

//API y sockets, mismo puerto
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

realtime.iniciar(io);
registrarSockets(io);
registrarPublico(io);

const PORT = Number(process.env.PORT) || 3000;
let tcp = null;
let udp = null;
let apagando = false;

//cierre ordenado del servidor
async function apagar(motivo, codigo = 0) {
    if (apagando) return;
    apagando = true;
    logger.info(`Servidor detenido (${motivo}), estuvo activo ${ciclo.minutosActivo()} min`);
    if (codigo === 0) ciclo.marcar('detenido', { motivo });

    //forzar salida si tarda
    setTimeout(() => process.exit(codigo), 5000).unref();
    try {
        io.close();
        if (tcp) tcp.close();
        if (udp) udp.close();
        await new Promise((resolve) => server.close(() => resolve()));
        await pool.end();
    } catch (err) {
        logger.warn(`Error al cerrar: ${err.message}`);
    }
    await cerrarLogs();
    process.exit(codigo);
}

//Ctrl+C, kill y cerrar terminal
process.on('SIGINT', () => apagar('Ctrl+C'));
process.on('SIGTERM', () => apagar('SIGTERM'));
process.on('SIGHUP', () => apagar('terminal cerrada'));

//errores sin manejar
process.on('unhandledRejection', (err) => {
    logger.error('Promesa rechazada sin manejar', { error: err && err.message, stack: err && err.stack });
});
process.on('uncaughtException', (err) => {
    logger.error('Excepción no controlada, el servidor se detiene', { error: err.message, stack: err.stack });
    ciclo.marcar('error', { error: err.message });
    apagar('error no controlado', 1);
});

async function iniciar() {
    ciclo.revisarCierreAnterior();

    if (!process.env.JWT_SECRET) {
        logger.error('Falta JWT_SECRET en backend/.env');
        await cerrarLogs();
        process.exit(1);
    }
    //probar MySQL primero
    try {
        await pool.query('SELECT 1');
    } catch (err) {
        logger.error(`No se pudo conectar a MySQL (${err.code || err.message})`);
        logger.error('Revise backend/.env y que database/schema.sql y seed.sql estén cargados');
        await cerrarLogs();
        process.exit(1);
    }

    server.listen(PORT, () => {
        ciclo.iniciarLatido();
        logger.info(`HotelSync v${version} iniciado en http://localhost:${PORT}`, {
            pid: process.pid, node: process.version, baseDatos: process.env.DB_NAME,
        });
        if (!fs.existsSync(app.dist)) logger.info('Sin frontend/dist: use npm run dev en frontend');
    });
    if (process.env.TCP_PORT) tcp = iniciarTcp(Number(process.env.TCP_PORT));
    udp = iniciarUdp(Number(process.env.UDP_PORT) || 4001);
}

iniciar();
