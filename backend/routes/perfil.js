const express = require('express');
const clienteService = require('../services/clienteService');
const contexto = require('../utils/contexto');
const { verificarToken, permitirRoles } = require('../middleware/auth');

//perfil del cliente Google
const router = express.Router();
router.use(verificarToken, permitirRoles('cliente'));

router.get('/', async (req, res) => {
    res.json({ perfil: await clienteService.perfil(req.usuario) });
});

router.put('/', async (req, res) => {
    const perfil = await clienteService.actualizarPerfil(req.body, contexto(req));
    res.json({ message: 'Teléfono actualizado', perfil });
});

module.exports = router;
