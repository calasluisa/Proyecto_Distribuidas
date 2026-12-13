const adminService = require('../services/adminService');
const contexto = require('../utils/contexto');

//GET /api/admin/estadisticas
async function estadisticas(req, res) {
    res.json(await adminService.estadisticas());
}

//POST /api/admin/liberar-bloqueos
async function liberarBloqueos(req, res) {
    res.json(await adminService.liberarBloqueos(contexto(req)));
}

//POST /api/admin/reset
async function resetear(req, res) {
    res.json({ message: 'Hotel reseteado', ...(await adminService.resetear(contexto(req))) });
}

//GET /api/admin/auditoria?entidad=&entidadId=&accion=&usuarioId=&desde=&hasta=&limite=
async function auditoria(req, res) {
    res.json(await adminService.consultarAuditoria(req.query));
}

//GET /api/admin/auditoria/acciones
async function accionesAuditoria(req, res) {
    res.json(await adminService.accionesAuditoria());
}

//GET /api/admin/logs/resumen?dia=
function resumenLogs(req, res) {
    res.json(adminService.resumenLogs(req.query));
}

//GET /api/admin/logs?dia=&nivel=&modulo=&buscar=&limite=
function logs(req, res) {
    res.json(adminService.leerLogs(req.query));
}

//GET /api/admin/cambios-sensibles
async function cambiosSensibles(req, res) {
    res.json(await adminService.cambiosSensibles(req.query.estado || 'pendiente'));
}

//PATCH /api/admin/cambios-sensibles/:id/revisado
async function revisarCambio(req, res) {
    res.json({ message: 'Cambio marcado como revisado', ...(await adminService.revisarCambio(req.params.id, contexto(req))) });
}

module.exports = { estadisticas, liberarBloqueos, resetear, auditoria, accionesAuditoria, resumenLogs, logs, cambiosSensibles, revisarCambio };
