const assert = require('assert').strict;
const Cliente = require('../models/Cliente');
const Usuario = require('../models/Usuario');
const clienteService = require('../services/clienteService');
const reservaService = require('../services/reservaService');

async function verificar() {
    const originales = {
        listarClientes: Cliente.listar,
        buscarCuentas: Usuario.buscarClientesSinFicha,
        porCedula: Cliente.porCedula,
        porCorreo: Cliente.porCorreo,
        porCorreoUsuario: Usuario.porCorreoConHash,
        crearCliente: Cliente.crear,
    };

    try {
        Cliente.listar = async (q) => {
            assert.equal(q, 'Alex');
            return [{
                id: 12, cedula: '0101010106', nombre: 'Alex Cliente',
                correo: 'alex@example.com', telefono: '', reservas: 2,
                cuenta: null, vinculado: false,
            }];
        };
        Usuario.buscarClientesSinFicha = async (q) => {
            assert.equal(q, 'Alex');
            return [{
                id: 34, nombre: 'Alex Cuenta', correo: 'cuenta@example.com', activo: true,
                creadoConGoogle: false, usaGoogle: true,
            }, {
                id: 35, nombre: 'Alex Cuenta inactiva', correo: 'inactiva@example.com', activo: false,
                creadoConGoogle: false, usaGoogle: false,
            }];
        };

        const encontrados = await clienteService.buscarParaReserva(' Alex ');
        assert.equal(encontrados.length, 3);
        const historial = encontrados.find((c) => c.id === 12);
        assert.equal(historial.reservas, 2);
        assert.equal(historial.soloCuenta, false);
        const cuenta = encontrados.find((c) => c.soloCuenta);
        assert.equal(cuenta.usuarioId, 34);
        assert.equal(cuenta.cuenta, 'google');
        assert.equal(cuenta.cedula, '');
        const cuentaInactiva = encontrados.find((c) => c.usuarioId === 35);
        assert.equal(cuentaInactiva.activo, false);
        assert.equal(Object.hasOwn(cuenta, 'passwordHash'), false);
        await assert.rejects(clienteService.buscarParaReserva('x'), (err) => err.status === 400);

        let clienteCreado;
        const cuentaReal = {
            id: 34, nombre: 'Alex Cuenta', correo: 'cuenta@example.com', rol: 'cliente',
        };
        Cliente.porCedula = async () => null;
        Cliente.porCorreo = async () => null;
        Usuario.porCorreoConHash = async () => cuentaReal;
        Cliente.crear = async (_conn, datos) => {
            clienteCreado = datos;
            return 55;
        };

        const id = await reservaService.resolverCliente({}, {
            cedula: '0101010106', nombre: 'ÁLEX CUENTA', correo: 'cuenta@example.com', telefono: '',
        }, { usuario: { rol: 'recepcionista' } });
        assert.equal(id, 55);
        assert.equal(clienteCreado.nombre, cuentaReal.nombre);
        assert.equal(clienteCreado.correo, cuentaReal.correo);

        await assert.rejects(
            reservaService.resolverCliente({}, {
                cedula: '0101010107', nombre: 'Otra Persona', correo: 'cuenta@example.com', telefono: '',
            }, { usuario: { rol: 'recepcionista' } }),
            (err) => err.status === 409,
        );

        Usuario.porCorreoConHash = async () => ({ ...cuentaReal, rol: 'recepcionista' });
        await assert.rejects(
            reservaService.resolverCliente({}, {
                cedula: '0101010108', nombre: cuentaReal.nombre, correo: 'cuenta@example.com', telefono: '',
            }, { usuario: { rol: 'recepcionista' } }),
            (err) => err.status === 409,
        );

        console.log('Búsqueda, selección y vinculación segura de clientes para reservas: OK');
    } finally {
        Cliente.listar = originales.listarClientes;
        Usuario.buscarClientesSinFicha = originales.buscarCuentas;
        Cliente.porCedula = originales.porCedula;
        Cliente.porCorreo = originales.porCorreo;
        Usuario.porCorreoConHash = originales.porCorreoUsuario;
        Cliente.crear = originales.crearCliente;
    }
}

verificar().catch((err) => {
    console.error(err);
    process.exitCode = 1;
});
