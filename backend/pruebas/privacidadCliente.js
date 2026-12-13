const assert = require('assert').strict;
const Reserva = require('../models/Reserva');
const Usuario = require('../models/Usuario');
const auditoria = require('../services/auditoriaService');
const authService = require('../services/authService');
const realtime = require('../services/realtime');

function socket(id, usuario, salas = []) {
    return {
        id,
        data: { usuario },
        salas: new Set(salas),
        recibidos: [],
        emit(evento, datos) { this.recibidos.push({ evento, datos }); },
    };
}

const recepcion = socket('recepcion-1', { id: 2, rol: 'recepcionista', correo: 'ana@example.com' }, ['rol:recepcionista']);
const clientePropio = socket('cliente-1', { id: 10, rol: 'cliente', correo: 'cliente@example.com' });
const otroCliente = socket('cliente-2', { id: 11, rol: 'cliente', correo: 'otro@example.com' });
const conexiones = [recepcion, clientePropio, otroCliente];

const namespace = {
    sockets: new Map(conexiones.map((s) => [s.id, s])),
    to(sala) {
        const salas = [sala];
        const destino = {
            to(otraSala) { salas.push(otraSala); return destino; },
            emit(evento, datos) {
                conexiones.filter((s) => salas.some((r) => s.salas.has(r)))
                    .forEach((s) => s.emit(evento, datos));
            },
        };
        return destino;
    },
};

realtime.iniciar({ of: () => namespace });

const reserva = { id: 41, correo: 'cliente@example.com', cliente: 'Cliente propio', cedula: '0123456789' };
const habitaciones = [{
    id: 5,
    numero: '202',
    reservaActual: { cliente: 'Datos que no deben filtrarse', cedula: '0987654321' },
}];

realtime.emitir('reserva-creada', {
    reserva, habitaciones, por: 'Cliente propio', porId: 10,
});

assert.equal(recepcion.recibidos[0].datos.reserva, reserva);
assert.equal(clientePropio.recibidos[0].datos.reserva, reserva);
assert.equal(clientePropio.recibidos[0].datos.por, undefined);
assert.equal(clientePropio.recibidos[0].datos.habitaciones[0].reservaActual, undefined);
assert.equal(otroCliente.recibidos[0].datos.reserva, undefined);
assert.equal(otroCliente.recibidos[0].datos.habitaciones[0].reservaActual, undefined);

realtime.emitir('estado-cambiado', { habitaciones, reserva, por: 'Recepción', porId: 2 });
assert.equal(clientePropio.recibidos[1].datos.reserva, undefined);
assert.equal(clientePropio.recibidos[1].datos.habitaciones[0].reservaActual, undefined);

realtime.emitir('evento-nuevo', { descripcion: 'Actividad privada de recepción' });
assert.equal(clientePropio.recibidos.length, 2);
assert.equal(otroCliente.recibidos.length, 2);
assert.equal(recepcion.recibidos.length, 3);

async function verificar() {
    let consulta;
    const db = {
        async query(sql, valores) {
            consulta = { sql, valores };
            return [[]];
        },
    };
    await Reserva.vigentes('cliente@example.com', db);
    assert.match(consulta.sql, /c\.correo = \?/);
    assert.ok(consulta.valores.includes('cliente@example.com'));

    const originalPorCorreo = Usuario.porCorreoConHash;
    const originalPorId = Usuario.porId;
    const originalCrear = Usuario.crear;
    const originalAuditoria = auditoria.registrar;
    const secretoAnterior = process.env.JWT_SECRET;
    let llamada = 0;
    let cuentaCreada;
    Usuario.porCorreoConHash = async () => {
        llamada += 1;
        return llamada === 1 ? null : {
            id: 12, nombre: 'cliente', correo: 'cliente@example.com', rol: 'cliente',
            activo: true, contrasenaConfigurada: false,
        };
    };
    Usuario.crear = async (_db, cuenta) => { cuentaCreada = cuenta; };
    Usuario.porId = async () => ({
        id: 12, nombre: 'cliente', correo: 'cliente@example.com', rol: 'cliente', activo: true,
    });
    auditoria.registrar = async () => {};
    process.env.JWT_SECRET = 'test-secret-for-customer-role';

    try {
        const sesion = await authService.loginGoogle({ email: 'cliente@example.com', email_verified: true });
        assert.equal(cuentaCreada.rol, 'cliente');
        assert.equal(cuentaCreada.contrasenaConfigurada, 0);
        assert.equal(sesion.usuario.rol, 'cliente');
        assert.equal(sesion.usuario.metodoAutenticacion, 'google');
        assert.equal(sesion.usuario.contrasenaConfigurada, false);
        const usuarioDelToken = await authService.usuarioDeToken(sesion.token);
        assert.equal(usuarioDelToken.metodoAutenticacion, 'google');
        assert.equal(usuarioDelToken.contrasenaConfigurada, false);
    } finally {
        Usuario.porCorreoConHash = originalPorCorreo;
        Usuario.porId = originalPorId;
        Usuario.crear = originalCrear;
        auditoria.registrar = originalAuditoria;
        if (secretoAnterior === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = secretoAnterior;
    }

    console.log('Rol de Google y privacidad de clientes: OK');
}

verificar().catch((err) => {
    console.error(err);
    process.exitCode = 1;
});
