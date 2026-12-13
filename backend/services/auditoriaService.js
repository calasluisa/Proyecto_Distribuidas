const Auditoria = require('../models/Auditoria');
const realtime = require('./realtime');
const logger = require('../logger').modulo('auditoria');

//guarda dentro de la transaccion
async function registrar(db, ctx, { accion, entidad, entidadId, descripcion, detalle }) {
    const usuario = ctx && ctx.usuario;
    const evento = await Auditoria.registrar(db, {
        accion, entidad, entidadId, descripcion, detalle,
        usuarioId: usuario ? usuario.id : null,
        usuario: usuario ? usuario.nombre : '',
        ip: (ctx && ctx.ip) || '',
    });
    logger.info(descripcion, { accion, entidad, entidadId, usuario: usuario && usuario.correo, requestId: ctx && ctx.requestId });
    return evento;
}

//avisa despues del commit
function publicar(evento) {
    if (evento && Auditoria.ENTIDADES_PANEL.includes(evento.entidad)) realtime.emitir('evento-nuevo', evento);
}

module.exports = { registrar, publicar, buscar: Auditoria.buscar, ultimosPanel: Auditoria.ultimosPanel, acciones: Auditoria.acciones };
