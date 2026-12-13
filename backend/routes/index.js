const express = require('express');
const { pool } = require('../config/db');

const router = express.Router();

//estado del servicio
router.get('/salud', async (req, res) => {
    await pool.query('SELECT 1');
    res.json({ estado: 'ok', servicio: 'hotelsync-api', version: '2.0.0', hora: new Date().toISOString() });
});

router.use('/publico', require('./publico'));
router.use('/auth', require('./auth'));
router.use('/habitaciones', require('./habitaciones'));
router.use('/reservas', require('./reservas'));
router.use('/clientes', require('./clientes'));
router.use('/perfil', require('./perfil'));
const usuarios = require('./usuarios');
router.use('/usuarios', usuarios);
//Alias para clientes de la API anteriores al cambio de nombre.
router.use('/empleados', usuarios);
router.use('/admin', require('./admin'));

module.exports = router;
