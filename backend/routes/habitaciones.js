const express = require('express');
const c = require('../controllers/habitacionController');
const { verificarToken, permitirRoles } = require('../middleware/auth');

const router = express.Router();
router.use(verificarToken);

//consulta para cualquier usuario autenticado
router.get('/', c.listar);
router.get('/disponibles', c.disponibles);
router.get('/catalogos', c.catalogos);
router.get('/gestion', permitirRoles('admin'), c.gestion);
router.get('/:id', c.obtener);
router.patch('/:id/estado', permitirRoles('admin', 'recepcionista'), c.cambiarEstado);

//solo administrador
router.post('/', permitirRoles('admin'), c.crear);
router.post('/pisos', permitirRoles('admin'), c.crearPiso);
router.put('/:id', permitirRoles('admin'), c.actualizar);
router.delete('/:id', permitirRoles('admin'), c.eliminar);

module.exports = router;
