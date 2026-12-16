const clienteService = require('../services/clienteService');
const contexto = require('../utils/contexto');

//GET /api/clientes?q=texto  o  ?cedula=1712345678
async function listar(req, res) {
    res.json(await clienteService.listar(req.query));
}

//GET /api/clientes/para-reserva?q=texto
async function buscarParaReserva(req, res) {
    res.json(await clienteService.buscarParaReserva(req.query.q));
}

//GET /api/clientes/:id
async function obtener(req, res) {
    res.json(await clienteService.obtener(req.params.id));
}

//POST /api/clientes
async function crear(req, res) {
    res.status(201).json(await clienteService.crear(req.body, contexto(req)));
}

//PUT /api/clientes/:id
async function actualizar(req, res) {
    res.json(await clienteService.actualizar(req.params.id, req.body, contexto(req)));
}

//DELETE /api/clientes/:id
async function eliminar(req, res) {
    res.json(await clienteService.eliminar(req.params.id, contexto(req)));
}

module.exports = { listar, buscarParaReserva, obtener, crear, actualizar, eliminar };
