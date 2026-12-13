const habitacionService = require('../services/habitacionService');
const lockService = require('../services/lockService');
const contexto = require('../utils/contexto');
const { idDeRuta } = require('../utils/validar');

//GET /api/habitaciones?piso=&tipoId=&estado=
async function listar(req, res) {
    const { piso, tipoId, estado } = req.query;
    res.json(await habitacionService.listar({ piso, tipoId, estado }));
}

//GET /api/habitaciones/disponibles?entrada=&salida=
async function disponibles(req, res) {
    res.json(await habitacionService.disponibles(req.query.entrada, req.query.salida));
}

//GET /api/habitaciones/catalogos
async function catalogos(req, res) {
    res.json(await habitacionService.catalogos());
}

//GET /api/habitaciones/:id
async function obtener(req, res) {
    const hab = await habitacionService.obtenerOFallar(idDeRuta(req.params.id));
    res.json({ ...hab, bloqueo: lockService.obtener(hab.id) });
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

module.exports = { listar, disponibles, catalogos, obtener, cambiarEstado, crear, actualizar };
