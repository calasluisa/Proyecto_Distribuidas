const habitacionService = require('../services/habitacionService');
const realtime = require('../services/realtime');
const logger = require('../logger').modulo('publico');

//eventos que cambian la disponibilidad
const EVENTOS = ['reserva-creada', 'reserva-cancelada', 'estado-cambiado', 'estado-reiniciado', 'catalogo-cambiado'];

//solo conteos, sin datos privados
async function disponibilidad() {
    const habitaciones = await habitacionService.listar();
    const porTipo = new Map();
    for (const h of habitaciones) {
        if (!porTipo.has(h.tipoId)) {
            porTipo.set(h.tipoId, { tipo: h.tipo, capacidad: h.capacidad, precioBase: h.precioBase, total: 0, disponibles: 0 });
        }
        const t = porTipo.get(h.tipoId);
        t.total += 1;
        if (h.estado === 'disponible') t.disponibles += 1;
    }
    const tipos = [...porTipo.values()];
    return {
        total: habitaciones.length,
        disponibles: tipos.reduce((s, t) => s + t.disponibles, 0),
        porTipo: tipos,
        actualizado: new Date().toISOString(),
    };
}

//canal /publico sin token
function registrarPublico(io) {
    const canal = io.of('/publico');
    let pendiente = null;

    canal.on('connection', (socket) => {
        disponibilidad()
            .then((datos) => socket.emit('disponibilidad', datos))
            .catch((err) => logger.error('No se pudo enviar la disponibilidad', { error: err.message }));
    });

    //agrupa cambios seguidos
    realtime.suscribir((evento) => {
        if (!EVENTOS.includes(evento) || pendiente) return;
        pendiente = setTimeout(async () => {
            pendiente = null;
            try {
                canal.emit('disponibilidad', await disponibilidad());
            } catch (err) {
                logger.error('No se pudo actualizar la disponibilidad', { error: err.message });
            }
        }, 300);
    });

    return canal;
}

module.exports = { registrarPublico, disponibilidad };
