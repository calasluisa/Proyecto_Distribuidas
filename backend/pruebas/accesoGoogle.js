const assert = require('assert').strict;
const Usuario = require('../models/Usuario');
const auditoria = require('../services/auditoriaService');
const realtime = require('../services/realtime');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-acceso-google';
auditoria.registrar = async () => {};
realtime.desconectarUsuario = () => {};
const authService = require('../services/authService');

const perfil = { email: 'persona@example.com', email_verified: true };
let cuenta;
let cambios;
Usuario.porCorreoConHash = async () => cuenta;
Usuario.actualizar = async (_db, _id, c) => { cambios = c; };

async function verificar() {
    //personal con Google
    cuenta = { id: 2, nombre: 'Ana', correo: perfil.email, rol: 'recepcionista', activo: true, contrasenaConfigurada: true, passwordHash: 'x' };
    await assert.rejects(authService.loginGoogle(perfil), (err) => err.status === 403);

    //registrada con contraseña
    cuenta = { id: 9, nombre: 'Cliente', correo: perfil.email, rol: 'cliente', activo: true, contrasenaConfigurada: true, passwordHash: 'x' };
    Usuario.usoGoogle = async () => false;
    cambios = null;
    let sesion = await authService.loginGoogle(perfil);
    assert.equal(sesion.contrasenaAnulada, true);
    assert.equal(cambios.contrasenaConfigurada, 0);
    assert.notEqual(cambios.passwordHash, 'x');

    //ya habia usado Google
    Usuario.usoGoogle = async () => true;
    cambios = null;
    sesion = await authService.loginGoogle(perfil);
    assert.equal(sesion.contrasenaAnulada, false);
    assert.equal(cambios, null);

    console.log('Google solo para clientes y anulación de contraseña previa: OK');
}

verificar().catch((err) => {
    console.error(err);
    process.exitCode = 1;
}).finally(() => require('../config/db').pool.end());
