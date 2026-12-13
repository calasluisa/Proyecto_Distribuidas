const { pool } = require('../config/db');

const SELECT_CLIENTE = 'SELECT id, cedula, nombre, correo, telefono, creado_en AS creadoEn FROM clientes';

//buscar cliente
async function listar(q, db = pool) {
    if (!q) {
        const [filas] = await db.query(`${SELECT_CLIENTE} ORDER BY nombre LIMIT 200`);
        return filas;
    }
    const patron = `%${q}%`;
    const [filas] = await db.query(
        `${SELECT_CLIENTE} WHERE cedula LIKE ? OR nombre LIKE ? OR correo LIKE ? ORDER BY nombre LIMIT 200`,
        [patron, patron, patron]);
    return filas;
}

async function porId(id, db = pool) {
    const [filas] = await db.query(`${SELECT_CLIENTE} WHERE id = ?`, [id]);
    return filas[0] || null;
}

async function porCedula(cedula, db = pool) {
    const [filas] = await db.query(`${SELECT_CLIENTE} WHERE cedula = ?`, [cedula]);
    return filas[0] || null;
}

async function crear(db, { cedula, nombre, correo, telefono = '' }) {
    const [res] = await db.query(
        'INSERT INTO clientes (cedula, nombre, correo, telefono) VALUES (?, ?, ?, ?)', [cedula, nombre, correo, telefono]);
    return res.insertId;
}

async function actualizar(db, id, { nombre, correo, telefono }) {
    await db.query('UPDATE clientes SET nombre = ?, correo = ?, telefono = ? WHERE id = ?', [nombre, correo, telefono, id]);
}

//crear o actualizar cliente
async function guardar(db, { cedula, nombre, correo, telefono = '' }) {
    await db.query(
        `INSERT INTO clientes (cedula, nombre, correo, telefono) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE nombre = VALUES(nombre), correo = VALUES(correo),
                                 telefono = IF(VALUES(telefono) = '', telefono, VALUES(telefono))`,
        [cedula, nombre, correo, telefono]);
    const [filas] = await db.query('SELECT id FROM clientes WHERE cedula = ?', [cedula]);
    return filas[0].id;
}

module.exports = { listar, porId, porCedula, crear, actualizar, guardar };
