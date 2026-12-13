//quien hace la peticion
function contexto(req) {
    return { usuario: req.usuario, ip: req.ip, requestId: req.id };
}

module.exports = contexto;
