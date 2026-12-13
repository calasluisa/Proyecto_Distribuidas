const assert = require('assert').strict;
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const Usuario = require('../models/Usuario');
const auditoria = require('../services/auditoriaService');

const transaccionAnterior = db.transaccion;
const buscarUsuarioAnterior = Usuario.porCorreoConHash;
const actualizarUsuarioAnterior = Usuario.actualizar;
const auditoriaAnterior = auditoria.registrar;
const secretoAnterior = process.env.JWT_SECRET;
db.transaccion = async (fn) => fn({});

let passwordHash;
Usuario.porCorreoConHash = async () => ({
    id: 7, nombre: 'Cliente', correo: 'cliente@example.com', activo: true,
    contrasenaConfigurada: false, passwordHash,
});
Usuario.actualizar = async (_conn, _id, cambios) => {
    passwordHash = cambios.passwordHash;
    assert.equal(cambios.contrasenaConfigurada, 1);
};
auditoria.registrar = async () => {};
process.env.JWT_SECRET = 'test-secret-for-password-setup';

const authService = require('../services/authService');
const nueva = 'Hotel!26';
const usuario = { id: 7, nombre: 'Cliente', correo: 'cliente@example.com' };

async function verificar() {
    passwordHash = await bcrypt.hash('HashInicial!2026', 10);
    const resultado = await authService.establecerContrasena({ contrasenaNueva: nueva }, {
        usuario: { ...usuario, metodoAutenticacion: 'google' },
    });
    assert.equal(await bcrypt.compare(nueva, passwordHash), true);
    assert.equal(resultado.usuario.contrasenaConfigurada, true);
    assert.equal(resultado.usuario.metodoAutenticacion, 'password');
    assert.equal(await bcrypt.compare(nueva, passwordHash), true);

    await assert.rejects(
        authService.establecerContrasena({ contrasenaNueva: 'calasluisa2026' }, {
            usuario: { ...usuario, metodoAutenticacion: 'google' },
        }),
        (err) => err.status === 400,
    );

    await assert.rejects(
        authService.establecerContrasena({ contrasenaActual: 'incorrecta', contrasenaNueva: 'Next!267' }, {
            usuario: { ...usuario, metodoAutenticacion: 'password' },
        }),
        (err) => err.status === 401,
    );
    assert.equal(await bcrypt.compare(nueva, passwordHash), true);
    console.log('Establecimiento seguro de contraseña local: OK');
}

verificar().catch((err) => {
    console.error(err);
    process.exitCode = 1;
}).finally(() => {
    db.transaccion = transaccionAnterior;
    Usuario.porCorreoConHash = buscarUsuarioAnterior;
    Usuario.actualizar = actualizarUsuarioAnterior;
    auditoria.registrar = auditoriaAnterior;
    if (secretoAnterior === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = secretoAnterior;
});
