const express = require('express');
const c = require('../controllers/clienteController');
const { verificarToken, permitirRoles } = require('../middleware/auth');

const router = express.Router();
router.use(verificarToken, permitirRoles('admin', 'recepcionista'));

router.get('/', c.listar);
router.get('/para-reserva', c.buscarParaReserva);
router.get('/:id', c.obtener);
router.post('/', c.crear);
router.put('/:id', c.actualizar);
router.delete('/:id', permitirRoles('admin'), c.eliminar);

module.exports = router;
