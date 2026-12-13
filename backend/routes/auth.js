const express = require('express');
const authController = require('../controllers/authController');
const { verificarToken } = require('../middleware/auth');

const router = express.Router();

router.post('/login', authController.login);
router.post('/registro', authController.registro);
router.get('/google', authController.iniciarGoogle);
router.post('/google/intercambiar', authController.intercambiarTicketGoogle);
router.get('/perfil', verificarToken, authController.perfil);
router.put('/contrasena', verificarToken, authController.establecerContrasena);

module.exports = router;
