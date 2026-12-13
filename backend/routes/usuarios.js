const express = require('express');
const c = require('../controllers/usuarioController');
const { verificarToken, permitirRoles } = require('../middleware/auth');

//gestion de usuarios: solo administrador
const router = express.Router();
router.use(verificarToken, permitirRoles('admin'));

router.get('/', c.listar);
router.get('/:id', c.obtener);
router.post('/', c.crear);
router.put('/:id', c.actualizar);
router.delete('/:id', c.eliminar);

module.exports = router;
