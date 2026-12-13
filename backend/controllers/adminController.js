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

//GET /api/admin/logs/resumen
function resumenLogs(req, res) {
    res.json(adminService.resumenLogs());
}

//GET /api/admin/logs?nivel=warn&buscar=texto&limite=100
function logs(req, res) {
    res.json(adminService.leerLogs(req.query));
}

module.exports = { estadisticas, liberarBloqueos, resetear, auditoria, accionesAuditoria, resumenLogs, logs };
