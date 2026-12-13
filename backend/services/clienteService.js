const { transaccion } = require('../config/db');
const Cliente = require('../models/Cliente');
const Reserva = require('../models/Reserva');
const auditoria = require('./auditoriaService');
const HttpError = require('../utils/HttpError');
const { Validador, texto, esCorreo, esCedula, idDeRuta } = require('../utils/validar');

function validar(datos, { conCedula = true } = {}) {
    const d = datos || {};
    const cliente = {
        cedula: texto(d.cedula), nombre: texto(d.nombre),
        correo: texto(d.correo).toLowerCase(), telefono: texto(d.telefono),
    };
    const v = new Validador();
    if (conCedula && !esCedula(cliente.cedula)) {
        v.error('cedula', 'Ingrese una cédula ecuatoriana válida de 10 dígitos.');
    }
    if (cliente.nombre.length < 3 || cliente.nombre.length > 100) v.error('nombre', 'El nombre debe tener entre 3 y 100 caracteres');
    if (!esCorreo(cliente.correo) || cliente.correo.length > 100) v.error('correo', 'Ingrese un correo válido de hasta 100 caracteres');
    if (cliente.telefono && !/^\d{7,15}$/.test(cliente.telefono)) v.error('telefono', 'El teléfono debe tener entre 7 y 15 dígitos');
    v.verificar('Revise los datos del cliente');
    return cliente;
}

async function listar({ q, cedula } = {}) {
    if (cedula) {
        const c = await Cliente.porCedula(texto(cedula));
        return c ? [c] : [];
    }
    return Cliente.listar(texto(q));
}

//cliente con historial
async function obtener(idTexto) {
    const id = idDeRuta(idTexto, 'id del cliente');
    const cliente = await Cliente.porId(id);
    if (!cliente) throw HttpError.notFound(`El cliente ${id} no existe`);
    const reservas = await Reserva.listar({ clienteId: id });
    return { ...cliente, reservas };
}

async function crear(datos, ctx) {
    const cliente = validar(datos);
    const id = await transaccion(async (conn) => {
        if (await Cliente.porCedula(cliente.cedula, conn)) throw HttpError.conflict(`Ya existe un cliente con la cédula ${cliente.cedula}`);
        const nuevoId = await Cliente.crear(conn, cliente);
        await auditoria.registrar(conn, ctx, {
            accion: 'crear', entidad: 'cliente', entidadId: nuevoId, descripcion: `Se registró el cliente ${cliente.nombre}`,
        });
        return nuevoId;
    });
    return Cliente.porId(id);
}

//la cedula no cambia
async function actualizar(idTexto, datos, ctx) {
    const id = idDeRuta(idTexto, 'id del cliente');
    const cambios = validar(datos, { conCedula: false });
    await transaccion(async (conn) => {
        const actual = await Cliente.porId(id, conn);
        if (!actual) throw HttpError.notFound(`El cliente ${id} no existe`);
        await Cliente.actualizar(conn, id, cambios);
        await auditoria.registrar(conn, ctx, {
            accion: 'editar', entidad: 'cliente', entidadId: id, descripcion: `Se editaron los datos del cliente ${actual.nombre}`,
            detalle: { antes: { nombre: actual.nombre, correo: actual.correo, telefono: actual.telefono }, despues: cambios },
        });
    });
    return Cliente.porId(id);
}

module.exports = { listar, obtener, crear, actualizar };
