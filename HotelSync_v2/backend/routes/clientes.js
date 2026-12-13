const express = require('express');
const c = require('../controllers/clienteController');
const { verificarToken } = require('../middleware/auth');

const router = express.Router();
router.use(verificarToken);

router.get('/', c.listar);
router.get('/:id', c.obtener);
router.post('/', c.crear);
router.put('/:id', c.actualizar);

module.exports = router;
