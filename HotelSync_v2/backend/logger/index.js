const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const { createLogger, format, transports } = require('winston');
require('winston-daily-rotate-file');

const LOG_DIR = path.join(__dirname, '..', 'logs');

//datos sensibles
const PROHIBIDAS = ['contrasena', 'password', 'password_hash', 'token', 'authorization'];
const ENMASCARAR = { cedula: (v) => enmascarar(v, 2, 2), correo: (v) => enmascararCorreo(v) };

function enmascarar(valor, inicio, fin) {
    const s = String(valor);
    if (s.length <= inicio + fin) return '*'.repeat(s.length);
    return s.slice(0, inicio) + '*'.repeat(s.length - inicio - fin) + s.slice(-fin);
}

function enmascararCorreo(valor) {
    const [usuario, dominio] = String(valor).split('@');
    return dominio ? `${enmascarar(usuario, 1, 1)}@${dominio}` : enmascarar(valor, 1, 1);
}

//ocultar datos sensibles
function limpiar(obj, profundidad = 0) {
    if (!obj || typeof obj !== 'object' || profundidad > 4) return obj;
    if (Array.isArray(obj)) return obj.map((v) => limpiar(v, profundidad + 1));
    const salida = {};
    for (const [clave, valor] of Object.entries(obj)) {
        const k = clave.toLowerCase();
        if (PROHIBIDAS.includes(k)) continue;
        if (ENMASCARAR[k] && valor != null) salida[clave] = ENMASCARAR[k](valor);
        else salida[clave] = limpiar(valor, profundidad + 1);
    }
    return salida;
}

//modifica el mismo objeto
const sanitizar = format((info) => {
    for (const clave of Object.keys(info)) {
        if (['level', 'message', 'timestamp'].includes(clave)) continue;
        const k = clave.toLowerCase();
        if (PROHIBIDAS.includes(k)) delete info[clave];
        else if (ENMASCARAR[k] && info[clave] != null) info[clave] = ENMASCARAR[k](info[clave]);
        else info[clave] = limpiar(info[clave]);
    }
    return info;
});

//JSON por linea
const formatoArchivo = format.combine(format.timestamp(), sanitizar(), format.errors({ stack: true }), format.json());

//formato legible para la consola
const formatoConsola = format.combine(
    format.timestamp({ format: 'HH:mm:ss' }),
    sanitizar(),
    format.colorize(),
    format.printf(({ timestamp, level, message, modulo, requestId, ...meta }) => {
        const extra = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
        return `${timestamp} ${level} [${modulo || 'app'}]${requestId ? ` (${requestId.slice(0, 8)})` : ''} ${message}${extra}`;
    })
);

const logger = createLogger({
    level: process.env.LOG_LEVEL || 'info',
    transports: [
        new transports.Console({ format: formatoConsola, silent: process.env.NODE_ENV === 'test' }),
        //un archivo por dia
        new transports.DailyRotateFile({
            dirname: LOG_DIR,
            filename: 'application-%DATE%.log',
            datePattern: 'YYYY-MM-DD',
            auditFile: path.join(LOG_DIR, '.rotacion', 'application.json'),
            maxSize: '20m',
            maxFiles: '14d',
            format: formatoArchivo,
        }),
        //solo errores
        new transports.DailyRotateFile({
            dirname: LOG_DIR,
            filename: 'errors-%DATE%.log',
            datePattern: 'YYYY-MM-DD',
            auditFile: path.join(LOG_DIR, '.rotacion', 'errors.json'),
            maxFiles: '30d',
            level: 'error',
            format: formatoArchivo,
        }),
    ],
});

//logger por modulo
logger.modulo = (nombre) => logger.child({ modulo: nombre });

//espera a escribir todo
logger.cerrar = () => new Promise((resolve) => {
    const archivos = logger.transports.filter((t) => t.filename);
    let pendientes = archivos.length;
    if (!pendientes) return resolve();
    archivos.forEach((t) => t.on('finish', () => { if (--pendientes === 0) resolve(); }));
    setTimeout(resolve, 2000);
    logger.end();
});

module.exports = logger;
module.exports.LOG_DIR = LOG_DIR;
module.exports.limpiar = limpiar;
