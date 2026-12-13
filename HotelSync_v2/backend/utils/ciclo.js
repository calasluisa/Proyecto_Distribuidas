const fs = require('fs');
const path = require('path');
const { LOG_DIR } = require('../logger');
const logger = require('../logger').modulo('servidor');

const MARCADOR = path.join(LOG_DIR, '.rotacion', 'servidor.json');
const LATIDO_MS = 10000;
let latido = null;
let inicio = Date.now();

function escribir(datos) {
    try {
        fs.mkdirSync(path.dirname(MARCADOR), { recursive: true });
        fs.writeFileSync(MARCADOR, JSON.stringify(datos));
    } catch (err) {
        logger.warn(`No se pudo escribir el marcador: ${err.message}`);
    }
}

function leer() {
    try { return JSON.parse(fs.readFileSync(MARCADOR, 'utf-8')); } catch { return null; }
}

//revisa como termino antes
function revisarCierreAnterior() {
    const previo = leer();
    if (!previo) return;
    if (previo.estado === 'activo') {
        logger.error('El servidor anterior terminó de forma inesperada', {
            pid: previo.pid, inicio: previo.inicio, ultimaSenal: previo.ultimaSenal,
        });
    } else if (previo.estado === 'error') {
        logger.warn('El servidor anterior se cayó por un error', { error: previo.error, hora: previo.ultimaSenal });
    }
}

//marca el servidor como activo
function iniciarLatido() {
    inicio = Date.now();
    const datos = () => ({ estado: 'activo', pid: process.pid, inicio: new Date(inicio).toISOString(), ultimaSenal: new Date().toISOString() });
    escribir(datos());
    latido = setInterval(() => escribir(datos()), LATIDO_MS);
    latido.unref();
}

function marcar(estado, extra = {}) {
    clearInterval(latido);
    escribir({ estado, pid: process.pid, inicio: new Date(inicio).toISOString(), ultimaSenal: new Date().toISOString(), ...extra });
}

//minutos desde el arranque
const minutosActivo = () => Math.round((Date.now() - inicio) / 60000);

module.exports = { revisarCierreAnterior, iniciarLatido, marcar, minutosActivo };
