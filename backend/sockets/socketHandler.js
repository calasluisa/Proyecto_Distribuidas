const authService = require('../services/authService');
const lockService = require('../services/lockService');
const habitacionService = require('../services/habitacionService');
const reservaService = require('../services/reservaService');
const auditoria = require('../services/auditoriaService');
const realtime = require('../services/realtime');
const Habitacion = require('../models/Habitacion');
const { clasificar } = require('../middleware/errorHandler');
const HttpError = require('../utils/HttpError');
const { hoy } = require('../utils/fechas');
const logger = require('../logger').modulo('socket');

//estado inicial
function habitacionesCliente(habitaciones) {
    return habitaciones.map(({ reservaActual, ...habitacion }) => habitacion);
}

function bloqueosCliente(bloqueos, socketId) {
    return bloqueos.map((bloqueo) => ({
        habitacionId: bloqueo.habitacionId,
        usuario: bloqueo.socketId === socketId ? 'Tú' : 'Otra persona',
        expiraEn: bloqueo.expiraEn,
        ...(bloqueo.socketId === socketId ? { socketId } : {}),
    }));
}

async function estadoInicial(usuario, socket) {
    const [catalogos, habitaciones, reservas, eventos] = await Promise.all([
        habitacionService.catalogos(), habitacionService.listar(),
        reservaService.listarVigentes(usuario), usuario.rol === 'cliente' ? Promise.resolve([]) : auditoria.ultimosPanel(20),
    ]);
    const cliente = usuario.rol === 'cliente';
    return {
        hoy: hoy(),
        ...catalogos,
        habitaciones: cliente ? habitacionesCliente(habitaciones) : habitaciones,
        reservas,
        bloqueos: cliente ? bloqueosCliente(lockService.listar(), socket.id) : lockService.listar(),
        eventos,
    };
}

//responder con ack
function responder(socket, fn) {
    return async (datos, cb) => {
        const respuesta = typeof cb === 'function' ? cb : () => {};
        try {
            respuesta({ ok: true, ...(await fn(datos)) });
        } catch (err) {
            const { status, message } = clasificar(err);
            if (status >= 500) logger.error(err.message, { stack: err.stack, usuario: socket.data.usuario.correo });
            respuesta({ ok: false, status, error: message });
        }
    };
}

function registrarSockets(io) {
    //JWT en el handshake
    io.use(async (socket, next) => {
        try {
            const token = socket.handshake.auth && socket.handshake.auth.token;
            if (!token) throw HttpError.unauthorized('Falta el token de acceso');
            const usuario = await authService.usuarioDeToken(token);
            if (!usuario.contrasenaConfigurada) {
                throw HttpError.forbidden('Configura tu contraseña antes de usar el sistema.');
            }
            socket.data.usuario = usuario;
            next();
        } catch (err) {
            const { message } = clasificar(err);
            logger.warn('Conexión WebSocket rechazada', { motivo: message, ip: socket.handshake.address });
            next(new Error(message));
        }
    });

    //avisar apartado vencido
    lockService.alExpirar((habitacionId) => realtime.emitir('habitacion-desbloqueada', { habitacionId, expirado: true }));

    io.on('connection', (socket) => {
        const usuario = socket.data.usuario;
        socket.join(`usuario:${usuario.id}`);
        socket.join(`rol:${usuario.rol}`);
        logger.info(`${usuario.nombre} se conectó al panel`, { usuario: usuario.correo, socketId: socket.id });

        //apartar habitacion 60 s
        socket.on('bloquear-habitacion', responder(socket, async (habitacionId) => {
            const hab = Number.isInteger(habitacionId) ? await Habitacion.porId(habitacionId) : null;
            if (!hab) throw HttpError.notFound('La habitación no existe');
            if (hab.estadoFisico === 'mantenimiento') throw HttpError.conflict(`La habitación ${hab.numero} está en mantenimiento`);

            //un apartado por pestaña
            lockService.liberarDeSocket(socket.id).forEach((id) => {
                if (id !== habitacionId) realtime.emitir('habitacion-desbloqueada', { habitacionId: id });
            });
            const r = lockService.bloquear(habitacionId, { usuarioId: usuario.id, usuario: usuario.nombre, socketId: socket.id });
            if (!r.ok) {
                const quien = usuario.rol === 'cliente' ? 'otra persona' : r.bloqueo.usuario;
                throw HttpError.conflict(`La habitación ${hab.numero} está siendo reservada por ${quien}`);
            }
            realtime.emitir('habitacion-bloqueada', r.bloqueo);
            return { bloqueo: r.bloqueo };
        }));

        socket.on('desbloquear-habitacion', responder(socket, (habitacionId) => {
            if (lockService.liberar(habitacionId, usuario.id)) realtime.emitir('habitacion-desbloqueada', { habitacionId });
            return {};
        }));

        //pedir estado completo
        socket.on('pedir-estado', responder(socket, async () => ({ estado: await estadoInicial(usuario, socket) })));

        //liberar al desconectarse
        socket.on('disconnect', () => {
            logger.info(`${usuario.nombre} se desconectó del panel`, { usuario: usuario.correo, socketId: socket.id });
            lockService.liberarDeSocket(socket.id).forEach((habitacionId) =>
                realtime.emitir('habitacion-desbloqueada', { habitacionId }));
        });

        estadoInicial(usuario, socket)
            .then((estado) => socket.emit('init', estado))
            .catch((err) => logger.error('No se pudo enviar el estado inicial', { error: err.message }));
    });
}

module.exports = registrarSockets;
