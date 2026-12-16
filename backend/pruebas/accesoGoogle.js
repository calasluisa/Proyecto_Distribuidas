const assert = require('assert').strict;
const Usuario = require('../models/Usuario');
const auditoria = require('../services/auditoriaService');
const googleOAuth = require('../services/googleOAuth');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-acceso-google';
auditoria.registrar = async () => {};
const authService = require('../services/authService');

const perfil = { email: 'persona@example.com', email_verified: true };
let cuenta;
let cambios;
Usuario.porCorreoConHash = async () => cuenta;
Usuario.actualizar = async (_db, _id, nuevosCambios) => { cambios = nuevosCambios; };

async function verificar() {
    let encabezados = {};
    const clientIdAnterior = process.env.GOOGLE_CLIENT_ID;
    const clientSecretAnterior = process.env.GOOGLE_CLIENT_SECRET;
    process.env.GOOGLE_CLIENT_ID = 'test-client-id';
    process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
    const autorizacion = new URL(googleOAuth.iniciar(
        { query: { acceso: 'personal' }, secure: false },
        { setHeader: (nombre, valor) => { encabezados[nombre] = valor; } },
    ));
    const cookie = encabezados['Set-Cookie'].split(';')[0];
    const cookieValor = cookie.slice(cookie.indexOf('=') + 1);
    const estado = autorizacion.searchParams.get('state');
    const validado = googleOAuth.validarEstado(
        { headers: { cookie }, query: { state: estado } },
        { setHeader: () => {} },
        estado,
    );
    assert.deepEqual(validado, { verifier: cookieValor.split('.')[1], acceso: 'personal' });
    assert.throws(
        () => googleOAuth.iniciar({ query: { acceso: 'admin' }, secure: false }, { setHeader: () => {} }),
        (err) => err.status === 400,
    );
    await assert.rejects(
        authService.loginGoogle({ ...perfil, email_verified: false }, {}, 'personal'),
        (err) => err.status === 401,
    );

    for (const [id, nombre, rol] of [[2, 'Ana', 'recepcionista'], [1, 'Administrador', 'admin']]) {
        cuenta = {
            id, nombre, correo: perfil.email, rol, activo: true,
            contrasenaConfigurada: true, passwordHash: 'hash-local-preservado',
        };
        cambios = null;
        const sesion = await authService.loginGoogle(perfil, {}, 'personal');
        assert.equal(sesion.usuario.id, id);
        assert.equal(sesion.usuario.rol, rol);
        assert.equal(sesion.usuario.metodoAutenticacion, 'google');
        assert.equal(sesion.usuario.contrasenaConfigurada, true);
        assert.equal(sesion.contrasenaAnulada, false);
        assert.equal(cambios, null);
    }

    cuenta = {
        id: 9, nombre: 'Cliente', correo: perfil.email, rol: 'cliente', activo: true,
        contrasenaConfigurada: true, passwordHash: 'hash-local-preservado',
    };
    cambios = null;
    const sesionCliente = await authService.loginGoogle(perfil, {}, 'cliente');
    assert.equal(sesionCliente.usuario.rol, 'cliente');
    assert.equal(sesionCliente.usuario.contrasenaConfigurada, true);
    assert.equal(cambios, null);
    cuenta = {
        id: 2, nombre: 'Ana', correo: perfil.email, rol: 'recepcionista', activo: true,
        contrasenaConfigurada: true, passwordHash: 'hash-local-preservado',
    };
    await assert.rejects(authService.loginGoogle(perfil, {}, 'cliente'), (err) => err.status === 403);
    cuenta = {
        id: 9, nombre: 'Cliente', correo: perfil.email, rol: 'cliente', activo: true,
        contrasenaConfigurada: true, passwordHash: 'hash-local-preservado',
    };
    await assert.rejects(authService.loginGoogle(perfil, {}, 'personal'), (err) => err.status === 403);

    cuenta = null;
    await assert.rejects(authService.loginGoogle(perfil, {}, 'personal'), (err) => err.status === 403);

    if (clientIdAnterior === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = clientIdAnterior;
    if (clientSecretAnterior === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
    else process.env.GOOGLE_CLIENT_SECRET = clientSecretAnterior;

    console.log('Google usa la cuenta y rol coincidentes, conserva la contraseña y valida el acceso: OK');
}

verificar().catch((err) => {
    console.error(err);
    process.exitCode = 1;
}).finally(() => require('../config/db').pool.end());
