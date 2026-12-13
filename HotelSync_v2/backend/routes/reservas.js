const express = require('express');
const c = require('../controllers/reservaController');
const { verificarToken } = require('../middleware/auth');

const router = express.Router();
router.use(verificarToken);

router.get('/', c.listar);
router.get('/:id', c.obtener);
router.post('/', c.crear);
router.patch('/:id/cancelar', c.cancelar);

module.exports = router;
