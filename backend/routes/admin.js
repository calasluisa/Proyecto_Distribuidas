const express = require('express');
const c = require('../controllers/adminController');
const { verificarToken, permitirRoles } = require('../middleware/auth');

//acciones de administracion: solo administrador
const router = express.Router();
router.use(verificarToken, permitirRoles('admin'));

router.get('/estadisticas', c.estadisticas);
router.post('/liberar-bloqueos', c.liberarBloqueos);
router.post('/reset', c.resetear);
router.get('/auditoria', c.auditoria);
router.get('/auditoria/acciones', c.accionesAuditoria);
router.get('/logs/resumen', c.resumenLogs);
router.get('/logs', c.logs);
router.get('/cambios-sensibles', c.cambiosSensibles);
router.patch('/cambios-sensibles/:id/revisado', c.revisarCambio);

module.exports = router;
