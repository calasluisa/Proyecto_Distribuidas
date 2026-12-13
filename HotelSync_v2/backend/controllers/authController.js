const authService = require('../services/authService');
const contexto = require('../utils/contexto');

//POST /api/auth/login
async function login(req, res) {
    const resultado = await authService.login(req.body, contexto(req));
    res.json({ message: 'Inicio de sesión exitoso', ...resultado });
}

//GET /api/auth/perfil
function perfil(req, res) {
    res.json(req.usuario);
}

module.exports = { login, perfil };
