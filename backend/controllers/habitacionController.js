const habitacionService = require('../services/habitacionService');
const lockService = require('../services/lockService');
const contexto = require('../utils/contexto');
const { idDeRuta } = require('../utils/validar');

function vistaHabitacion(habitacion, usuario) {
    if (usuario.rol !== 'cliente') return habitacion;
    const { reservaActual, ...publica } = habitacion;
    return publica;
}

//GET /api/habitaciones?piso=&tipoId=&estado=
async function listar(req, res) {
    const { piso, tipoId, estado } = req.query;
    const habitaciones = await habitacionService.listar({ piso, tipoId, estado });
    res.json(habitaciones.map((h) => vistaHabitacion(h, req.usuario)));
}

//GET /api/habitaciones/disponibles?entrada=&salida=
async function disponibles(req, res) {
    const habitaciones = await habitacionService.disponibles(req.query.entrada, req.query.salida);
    res.json(habitaciones.map((h) => vistaHabitacion(h, req.usuario)));
}

//GET /api/habitaciones/catalogos
async function catalogos(req, res) {
    res.json(await habitacionService.catalogos());
}

//GET /api/habitaciones/:id
async function obtener(req, res) {
    const hab = await habitacionService.obtenerOFallar(idDeRuta(req.params.id));
    const bloqueo = lockService.obtener(hab.id);
    const vistaBloqueo = req.usuario.rol === 'cliente' && bloqueo
        ? {
            habitacionId: bloqueo.habitacionId,
            usuario: bloqueo.usuarioId === req.usuario.id ? 'Tú' : 'Otra persona',
            expiraEn: bloqueo.expiraEn,
            ...(bloqueo.usuarioId === req.usuario.id ? { socketId: bloqueo.socketId } : {}),
        }
        : bloqueo;
    res.json({ ...vistaHabitacion(hab, req.usuario), bloqueo: vistaBloqueo });
}

//PATCH /api/habitaciones/:id/estado
async function cambiarEstado(req, res) {
    const r = await habitacionService.cambiarEstado(idDeRuta(req.params.id), req.body && req.body.accion, contexto(req));
    res.json({ message: 'Estado actualizado', ...r });
}

//POST /api/habitaciones (admin)
async function crear(req, res) {
    res.status(201).json(await habitacionService.crear(req.body, contexto(req)));
}

//PUT /api/habitaciones/:id (admin)
async function actualizar(req, res) {
    res.json(await habitacionService.actualizar(req.params.id, req.body, contexto(req)));
}

//DELETE /api/habitaciones/:id (admin)
async function eliminar(req, res) {
    res.json(await habitacionService.eliminar(req.params.id, contexto(req)));
}

//GET /api/habitaciones/gestion (admin)
async function gestion(req, res) {
    res.json(await habitacionService.gestion());
}

//POST /api/habitaciones/pisos (admin)
async function crearPiso(req, res) {
    res.status(201).json(await habitacionService.crearPiso(contexto(req)));
}

module.exports = { listar, disponibles, catalogos, obtener, cambiarEstado, crear, actualizar, eliminar, gestion, crearPiso };
