const reservaService = require('../services/reservaService');
const contexto = require('../utils/contexto');

//GET /api/reservas?estado=&desde=&hasta=&clienteId=&habitacionId=
async function listar(req, res) {
    res.json(await reservaService.listar(req.query, req.usuario));
}

//GET /api/reservas/:id
async function obtener(req, res) {
    res.json(await reservaService.obtener(req.params.id, req.usuario));
}

//POST /api/reservas
async function crear(req, res) {
    const { reserva, habitaciones } = await reservaService.crear(req.body, contexto(req));
    res.status(201).location(`/api/reservas/${reserva.id}`).json({ message: `Reserva #${reserva.id} creada`, reserva, habitaciones });
}

//PATCH /api/reservas/:id/cancelar
async function cancelar(req, res) {
    const r = await reservaService.cancelar(req.params.id, req.body && req.body.motivo, contexto(req));
    res.json({ message: `Reserva #${r.reserva.id} cancelada`, ...r });
}

module.exports = { listar, obtener, crear, cancelar };
