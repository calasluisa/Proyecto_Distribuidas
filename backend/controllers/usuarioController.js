const usuarioService = require('../services/usuarioService');
const contexto = require('../utils/contexto');

//GET /api/usuarios?tipo=personal|clientes
async function listar(req, res) {
    res.json(await usuarioService.listar(req.query.tipo));
}

//GET /api/usuarios/:id
async function obtener(req, res) {
    res.json(await usuarioService.obtener(req.params.id));
}

//POST /api/usuarios
async function crear(req, res) {
    res.status(201).json(await usuarioService.crear(req.body, contexto(req)));
}

//PUT /api/usuarios/:id
async function actualizar(req, res) {
    res.json(await usuarioService.actualizar(req.params.id, req.body, contexto(req)));
}

//DELETE /api/usuarios/:id
async function eliminar(req, res) {
    const usuario = await usuarioService.eliminar(req.params.id, contexto(req));
    res.json({ message: `Usuario ${usuario.nombre} eliminado`, usuario });
}

module.exports = { listar, obtener, crear, actualizar, eliminar };
