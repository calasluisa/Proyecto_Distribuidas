//apartado temporal de 60 s

const DURACION_MS = 60000;
const bloqueos = new Map();          //habitacionId -> bloqueo
let alExpirarFn = () => {};

function publico(b) {
    return b ? { habitacionId: b.habitacionId, usuarioId: b.usuarioId, usuario: b.usuario, socketId: b.socketId, expiraEn: b.expiraEn } : null;
}

//al vencer un bloqueo
function alExpirar(fn) {
    alExpirarFn = fn;
}

function obtener(habitacionId) {
    return publico(bloqueos.get(habitacionId));
}

function listar() {
    return [...bloqueos.values()].map(publico);
}

function bloquear(habitacionId, { usuarioId, usuario, socketId }) {
    const actual = bloqueos.get(habitacionId);
    if (actual && actual.usuarioId !== usuarioId) {
        return { ok: false, bloqueo: publico(actual) };       //ya lo tiene otro empleado
    }
    if (actual) clearTimeout(actual.timer);
    const nuevo = { habitacionId, usuarioId, usuario, socketId, expiraEn: Date.now() + DURACION_MS };
    nuevo.timer = setTimeout(() => {
        bloqueos.delete(habitacionId);
        alExpirarFn(habitacionId);
    }, DURACION_MS);
    bloqueos.set(habitacionId, nuevo);
    return { ok: true, bloqueo: publico(nuevo) };
}

//liberar un bloqueo
function liberar(habitacionId, usuarioId) {
    const b = bloqueos.get(habitacionId);
    if (!b) return false;
    if (usuarioId !== undefined && b.usuarioId !== usuarioId) return false;
    clearTimeout(b.timer);
    bloqueos.delete(habitacionId);
    return true;
}

//liberar por condicion
function liberarSi(condicion) {
    const liberadas = [];
    for (const [id, b] of bloqueos) {
        if (condicion(b)) {
            clearTimeout(b.timer);
            bloqueos.delete(id);
            liberadas.push(id);
        }
    }
    return liberadas;
}

const liberarDeSocket = (socketId) => liberarSi((b) => b.socketId === socketId);
const liberarTodos = () => liberarSi(() => true);

module.exports = { alExpirar, obtener, listar, bloquear, liberar, liberarDeSocket, liberarTodos };
