const empleadoService = require('../services/empleadoService');
const contexto = require('../utils/contexto');

//GET /api/empleados
async function listar(req, res) {
    res.json(await empleadoService.listar());
}

//GET /api/empleados/:id
async function obtener(req, res) {
    res.json(await empleadoService.obtener(req.params.id));
}

//POST /api/empleados
async function crear(req, res) {
    res.status(201).json(await empleadoService.crear(req.body, contexto(req)));
}

//PUT /api/empleados/:id
async function actualizar(req, res) {
    res.json(await empleadoService.actualizar(req.params.id, req.body, contexto(req)));
}

//DELETE /api/empleados/:id
async function eliminar(req, res) {
    const empleado = await empleadoService.eliminar(req.params.id, contexto(req));
    res.json({ message: `Empleado ${empleado.nombre} eliminado`, empleado });
}

module.exports = { listar, obtener, crear, actualizar, eliminar };
