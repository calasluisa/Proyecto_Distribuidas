const { pool } = require('../config/db');

const SELECT_HABITACION = `
    SELECT h.id, h.numero, h.estado AS estadoFisico, p.id AS pisoId, p.numero AS piso,
           t.id AS tipoId, t.nombre AS tipo, t.capacidad, t.precio_base AS precioBase, t.servicios
    FROM habitaciones h
    JOIN pisos p ON p.id = h.piso_id
    JOIN tipos_habitacion t ON t.id = h.tipo_id`;

async function todas(db = pool) {
    const [filas] = await db.query(`${SELECT_HABITACION} ORDER BY h.numero`);
    return filas;
}

async function porId(id, db = pool) {
    const [filas] = await db.query(`${SELECT_HABITACION} WHERE h.id = ?`, [id]);
    return filas[0] || null;
}

async function porNumero(numero, db = pool) {
    const [filas] = await db.query(`${SELECT_HABITACION} WHERE h.numero = ?`, [numero]);
    return filas[0] || null;
}

//bloqueo pesimista, orden por id
async function bloquear(db, ids) {
    const [filas] = await db.query(`${SELECT_HABITACION} WHERE h.id IN (?) ORDER BY h.id FOR UPDATE`, [ids]);
    return filas;
}

async function actualizarEstado(db, ids, estado) {
    await db.query('UPDATE habitaciones SET estado = ? WHERE id IN (?)', [estado, ids]);
}

async function crear(db, { numero, pisoId, tipoId }) {
    const [res] = await db.query('INSERT INTO habitaciones (numero, piso_id, tipo_id) VALUES (?, ?, ?)', [numero, pisoId, tipoId]);
    return res.insertId;
}

async function actualizar(db, id, { numero, pisoId, tipoId }) {
    await db.query('UPDATE habitaciones SET numero = ?, piso_id = ?, tipo_id = ? WHERE id = ?', [numero, pisoId, tipoId, id]);
}

async function pisos(db = pool) {
    const [filas] = await db.query('SELECT id, numero, descripcion FROM pisos ORDER BY numero');
    return filas;
}

async function tipos(db = pool) {
    const [filas] = await db.query(
        'SELECT id, nombre, capacidad, precio_base AS precioBase, servicios FROM tipos_habitacion ORDER BY id');
    return filas;
}

module.exports = { todas, porId, porNumero, bloquear, actualizarEstado, crear, actualizar, pisos, tipos };
