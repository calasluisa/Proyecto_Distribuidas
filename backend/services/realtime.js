//avisos a todos los clientes
let io = null;
const suscriptores = [];

function iniciar(servidorIo) {
    io = servidorIo;
}

function emitirACliente(socket, evento, datos) {
    if (evento === 'evento-nuevo') return;

    if (evento === 'reserva-creada' || evento === 'reserva-cancelada') {
        const correoCliente = socket.data.usuario.correo.toLowerCase();
        const esPropia = datos.reserva && datos.reserva.correo.toLowerCase() === correoCliente;
        const mensaje = { ...datos };
        delete mensaje.por;
        delete mensaje.porId;
        mensaje.habitaciones = (datos.habitaciones || []).map(({ reservaActual, ...habitacion }) => habitacion);
        if (!esPropia) delete mensaje.reserva;
        socket.emit(evento, mensaje);
        return;
    }

    if (evento === 'estado-cambiado') {
        socket.emit(evento, {
            habitaciones: (datos.habitaciones || []).map(({ reservaActual, ...habitacion }) => habitacion),
        });
        return;
    }

    if (evento === 'habitacion-bloqueada') {
        const esPropia = datos.socketId === socket.id;
        socket.emit(evento, {
            habitacionId: datos.habitacionId,
            usuario: esPropia ? 'Tú' : 'Otra persona',
            expiraEn: datos.expiraEn,
            ...(esPropia ? { socketId: socket.id } : {}),
        });
        return;
    }

    socket.emit(evento, datos);
}

function emitir(evento, datos) {
    if (io) {
        const namespace = io.of('/');
        namespace.to('rol:admin').to('rol:recepcionista').emit(evento, datos);
        namespace.sockets.forEach((socket) => {
            if (socket.data.usuario && socket.data.usuario.rol === 'cliente') {
                emitirACliente(socket, evento, datos);
            }
        });
    }
    suscriptores.forEach((fn) => {
        try { fn(evento, datos); } catch (err) { console.error('Error en suscriptor:', err.message); }
    });
}

//solo a un rol
function emitirARol(rol, evento, datos) {
    if (io) io.of('/').to(`rol:${rol}`).emit(evento, datos);
}

//suscripcion a eventos
function suscribir(fn) {
    suscriptores.push(fn);
}

//desconectar a un usuario
function desconectarUsuario(usuarioId) {
    if (io) io.in(`usuario:${usuarioId}`).disconnectSockets(true);
}

module.exports = { iniciar, emitir, emitirARol, suscribir, desconectarUsuario };
