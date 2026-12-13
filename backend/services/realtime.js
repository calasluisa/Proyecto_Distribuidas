//avisos a todos los clientes
let io = null;
const suscriptores = [];

function iniciar(servidorIo) {
    io = servidorIo;
}

function emitir(evento, datos) {
    if (io) io.emit(evento, datos);
    suscriptores.forEach((fn) => {
        try { fn(evento, datos); } catch (err) { console.error('Error en suscriptor:', err.message); }
    });
}

//suscripcion a eventos
function suscribir(fn) {
    suscriptores.push(fn);
}

//desconectar a un empleado
function desconectarUsuario(usuarioId) {
    if (io) io.in(`usuario:${usuarioId}`).disconnectSockets(true);
}

module.exports = { iniciar, emitir, suscribir, desconectarUsuario };
