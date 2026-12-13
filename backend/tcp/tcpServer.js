const net = require('net');
const authService = require('../services/authService');
const habitacionService = require('../services/habitacionService');
const reservaService = require('../services/reservaService');
const realtime = require('../services/realtime');
const { clasificar } = require('../middleware/errorHandler');
const HttpError = require('../utils/HttpError');
const logger = require('../logger').modulo('tcp');

const PREFIJO = '[HOTELSYNC]';
const LINEA = '----------------------------------------';
const ETIQUETA = { disponible: 'Disponible', reservada: 'Reservada', ocupada: 'Ocupada', limpieza: 'En limpieza', mantenimiento: 'Mantenimiento' };

const AYUDA = [
    'Comandos disponibles:',
    '  /resumen                         cantidad de habitaciones por estado',
    '  /habitaciones [piso]             lista de habitaciones (opcional: solo un piso)',
    '  /reservas                        reservas vigentes',
    '  /reservar <hab> <cedula> <entrada> <salida> <correo> <nombre completo>',
    '  /cancelar <idReserva>            cancela una reserva activa',
    '  /accion <hab> <accion>           checkin | checkout | limpieza-terminada | mantenimiento-on | mantenimiento-off',
    '  /ayuda                           muestra esta ayuda',
    '  salir                            cierra la conexion',
].join('\n');

const sesiones = new Map();   //socket -> empleado autenticado

function enviar(socket, texto) {
    if (!socket.destroyed) socket.write(texto + '\n');
}

const lineaHabitacion = (h) =>
    `${h.numero}  piso ${h.piso}  ${h.tipo.padEnd(11)} ${ETIQUETA[h.estado].padEnd(13)}` +
    (h.reservaActual ? ` ${h.reservaActual.cliente}` : '');

const lineaReserva = (r) =>
    `#${r.id}  hab ${r.habitaciones.map((h) => h.numero).join(',')}  ${r.cliente}  ${r.fechaEntrada} -> ${r.fechaSalida}  [${r.estado}]`;

async function ejecutar(socket, linea) {
    const ctx = { usuario: sesiones.get(socket), ip: socket.remoteAddress };
    const [comando, ...args] = linea.split(/\s+/);

    switch (comando.toLowerCase()) {
        case '/ayuda':
            return AYUDA;

        case '/resumen': {
            const habitaciones = await habitacionService.listar();
            const cuenta = {};
            habitaciones.forEach((h) => { cuenta[h.estado] = (cuenta[h.estado] || 0) + 1; });
            return [LINEA, 'ESTADO DEL HOTEL', ...Object.keys(ETIQUETA).map((e) => `${ETIQUETA[e]}: ${cuenta[e] || 0}`), LINEA].join('\n');
        }

        case '/habitaciones': {
            const habitaciones = await habitacionService.listar(args[0] ? { piso: args[0] } : {});
            return habitaciones.length ? habitaciones.map(lineaHabitacion).join('\n') : 'No hay habitaciones para ese piso';
        }

        case '/reservas': {
            const reservas = await reservaService.listarVigentes();
            return reservas.length ? reservas.map(lineaReserva).join('\n') : 'No hay reservas vigentes';
        }

        case '/reservar': {
            const m = linea.match(/^\/reservar\s+(\S+)\s+(\d{10})\s+(\d{4}-\d{2}-\d{2})\s+(\d{4}-\d{2}-\d{2})\s+(\S+@\S+)\s+(.+)$/i);
            if (!m) throw HttpError.badRequest('Uso: /reservar <hab> <cedula> <entrada AAAA-MM-DD> <salida AAAA-MM-DD> <correo> <nombre completo>');
            const hab = await habitacionService.buscarPorNumero(m[1]);
            if (!hab) throw HttpError.notFound(`La habitación ${m[1]} no existe`);
            const { reserva } = await reservaService.crear({
                habitacionIds: [hab.id],
                cliente: { cedula: m[2], nombre: m[6], correo: m[5] },
                fechaEntrada: m[3], fechaSalida: m[4],
            }, ctx);
            return `Reserva #${reserva.id} creada: habitación ${hab.numero}, total $${reserva.total}`;
        }

        case '/cancelar': {
            const id = Number(args[0]);
            if (!Number.isInteger(id)) throw HttpError.badRequest('Uso: /cancelar <idReserva>');
            await reservaService.cancelar(id, 'desde consola TCP', ctx);
            return `Reserva #${id} cancelada`;
        }

        case '/accion': {
            if (args.length < 2) throw HttpError.badRequest('Uso: /accion <hab> <accion>');
            const hab = await habitacionService.buscarPorNumero(args[0]);
            if (!hab) throw HttpError.notFound(`La habitación ${args[0]} no existe`);
            const { habitacion } = await habitacionService.cambiarEstado(hab.id, args[1].toLowerCase(), ctx);
            return `Habitación ${habitacion.numero}: ahora está ${ETIQUETA[habitacion.estado].toLowerCase()}`;
        }

        default:
            throw HttpError.badRequest('Comando no reconocido. Escriba /ayuda para ver los comandos');
    }
}

async function procesarLinea(socket, linea) {
    linea = linea.trim();
    if (!linea) return;

    if (linea.toLowerCase() === 'salir') {
        enviar(socket, `${PREFIJO} Hasta pronto.`);
        socket.end();
        return;
    }

    try {
        //primero iniciar sesion
        if (!sesiones.has(socket)) {
            const m = linea.match(/^\/login\s+(\S+)\s+(\S+)$/i);
            if (!m) throw HttpError.unauthorized('Inicie sesión con: /login <correo> <contraseña>');
            const { usuario } = await authService.login({ correo: m[1], contrasena: m[2], acceso: 'personal' }, { ip: socket.remoteAddress });
            if (!['admin', 'recepcionista'].includes(usuario.rol)) {
                throw HttpError.forbidden('La consola TCP es solo para administración y recepción.');
            }
            sesiones.set(socket, usuario);
            logger.info(`${usuario.nombre} inició sesión en la consola TCP`, { usuario: usuario.correo });
            enviar(socket, `${PREFIJO} Bienvenido, ${usuario.nombre} (${usuario.rol}). Escriba /ayuda para ver los comandos.`);
            return;
        }
        enviar(socket, await ejecutar(socket, linea));
    } catch (err) {
        const { status, message } = clasificar(err);
        if (status >= 500) logger.error(err.message, { stack: err.stack });
        enviar(socket, `${PREFIJO} Error: ${message}`);
    }
}

//avisos para la consola
function avisoDe(evento, datos) {
    const numeros = (habs) => (habs || []).map((h) => h.numero).join(', ');
    if (evento === 'reserva-creada') {
        const r = datos.reserva;
        return `Nueva reserva #${r.id}: habitación ${numeros(r.habitaciones)}, ${r.cliente}, ${r.fechaEntrada} -> ${r.fechaSalida}`;
    }
    if (evento === 'reserva-cancelada') return `Reserva #${datos.reserva.id} cancelada (habitación ${numeros(datos.reserva.habitaciones)})`;
    if (evento === 'estado-cambiado') {
        return datos.habitaciones.map((h) => `Habitación ${h.numero}: ahora está ${ETIQUETA[h.estado].toLowerCase()}`).join('\n');
    }
    return null;
}

function iniciarTcp(puerto) {
    realtime.suscribir((evento, datos) => {
        const aviso = avisoDe(evento, datos);
        if (!aviso) return;
        for (const [socket, usuario] of sesiones) {
            if (usuario.id !== datos.porId) enviar(socket, `${PREFIJO} [aviso] ${aviso}`);
        }
    });

    const server = net.createServer((socket) => {
        logger.info(`Conexión TCP desde ${socket.remoteAddress}:${socket.remotePort}`);
        enviar(socket, `${PREFIJO} Consola de recepción. Inicie sesión con: /login <correo> <contraseña>`);
        socket.setEncoding('utf8');
        let buffer = '';

        //procesar linea por linea
        let cola = Promise.resolve();
        socket.on('data', (data) => {
            buffer += data;
            const lineas = buffer.split('\n');
            buffer = lineas.pop();
            lineas.forEach((l) => { cola = cola.then(() => procesarLinea(socket, l)); });
        });
        socket.on('close', () => sesiones.delete(socket));
        socket.on('error', (err) => {
            logger.warn(`Error de conexión TCP: ${err.message}`);
            sesiones.delete(socket);
        });
    });

    server.on('error', (err) => logger.error(`Error del servidor TCP: ${err.message}`));
    server.listen(puerto, () => logger.info(`Consola TCP escuchando en el puerto ${puerto}`));
    return server;
}

module.exports = { iniciarTcp };
