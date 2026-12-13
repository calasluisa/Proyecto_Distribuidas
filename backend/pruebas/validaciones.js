const assert = require('assert').strict;
const { esCedula } = require('../utils/validar');
const { esContrasenaValida } = require('../utils/validarContrasena');
const reservaService = require('../services/reservaService');
const { hoy, sumarDias } = require('../utils/fechas');

assert.equal(esCedula('0101010106'), true);
assert.equal(esCedula('3000000004'), true);
assert.equal(esCedula('3010101010'), false);
assert.equal(esCedula('2501010108'), false);
assert.equal(esCedula('0161010103'), false);
assert.equal(esCedula('0101010107'), false);
assert.equal(esCedula('01010101060'), false);
assert.equal(esContrasenaValida('Hotel!26'), true);
assert.equal(esContrasenaValida('calasluisa2026'), false);
assert.equal(esContrasenaValida('Hotel!261'), true);
assert.equal(esContrasenaValida('Admin123*'), true);
assert.equal(esContrasenaValida('Hotel!2'), false);

const entrada = hoy();
const datos = {
    habitacionId: 1,
    fechaEntrada: entrada,
    fechaSalida: sumarDias(entrada, 1),
    cliente: {
        cedula: '0101010106',
        nombre: 'Cliente de prueba',
        correo: 'cliente@example.com',
        telefono: '',
    },
};
assert.equal(reservaService.validar(datos).cliente.cedula, '0101010106');
assert.throws(
    () => reservaService.validar({ ...datos, cliente: { ...datos.cliente, cedula: '0101010107' } }),
    (err) => err.status === 400,
);
console.log('Validación de cédula ecuatoriana y reserva: OK');
