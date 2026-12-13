const { randomUUID } = require('crypto');

//id unico por peticion
function requestId(req, res, next) {
    req.id = req.get('X-Request-Id') || randomUUID();
    res.setHeader('X-Request-Id', req.id);
    next();
}

module.exports = requestId;
