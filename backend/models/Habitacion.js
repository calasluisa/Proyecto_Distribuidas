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

async function actualizarTipo(db, id, tipoId) {
    await db.query('UPDATE habitaciones SET tipo_id = ? WHERE id = ?', [tipoId, id]);
}

async function eliminar(db, id) {
    await db.query('DELETE FROM habitaciones WHERE id = ?', [id]);
}

//veces que se reservo
async function totalReservas(db, id) {
    const [[fila]] = await db.query('SELECT COUNT(*) AS total FROM reserva_habitaciones WHERE habitacion_id = ?', [id]);
    return Number(fila.total);
}

//para la gestion
async function conReservas(db = pool) {
    const [filas] = await db.query(`
        SELECT h.id, h.numero, h.estado AS estadoFisico, p.id AS pisoId, p.numero AS piso,
               t.id AS tipoId, t.nombre AS tipo, t.capacidad, t.precio_base AS precioBase,
               (SELECT COUNT(*) FROM reserva_habitaciones rh WHERE rh.habitacion_id = h.id) AS reservas
        FROM habitaciones h
        JOIN pisos p ON p.id = h.piso_id
        JOIN tipos_habitacion t ON t.id = h.tipo_id
        ORDER BY p.numero, h.numero`);
    return filas.map((f) => ({ ...f, reservas: Number(f.reservas) }));
}

async function pisos(db = pool) {
    const [filas] = await db.query(`
        SELECT p.id, p.numero, p.descripcion, COUNT(h.id) AS habitaciones
        FROM pisos p LEFT JOIN habitaciones h ON h.piso_id = p.id
        GROUP BY p.id, p.numero, p.descripcion ORDER BY p.numero`);
    return filas.map((f) => ({ ...f, habitaciones: Number(f.habitaciones) }));
}

//serializa altas del piso
async function bloquearPiso(db, pisoId) {
    const [filas] = await db.query('SELECT id, numero, descripcion FROM pisos WHERE id = ? FOR UPDATE', [pisoId]);
    return filas[0] || null;
}

async function numerosDelPiso(db, pisoId) {
    const [filas] = await db.query('SELECT numero FROM habitaciones WHERE piso_id = ?', [pisoId]);
    return filas.map((f) => f.numero);
}

async function ultimoPiso(db) {
    const [[fila]] = await db.query('SELECT COALESCE(MAX(numero), 0) AS numero FROM pisos FOR UPDATE');
    return Number(fila.numero);
}

async function crearPiso(db, { numero, descripcion }) {
    const [res] = await db.query('INSERT INTO pisos (numero, descripcion) VALUES (?, ?)', [numero, descripcion]);
    return res.insertId;
}

async function tipos(db = pool) {
    const [filas] = await db.query(
        'SELECT id, nombre, capacidad, precio_base AS precioBase, servicios FROM tipos_habitacion ORDER BY id');
    return filas;
}

module.exports = {
    todas, porId, porNumero, bloquear, actualizarEstado, crear, actualizarTipo, eliminar, totalReservas,
    conReservas, pisos, bloquearPiso, numerosDelPiso, ultimoPiso, crearPiso, tipos,
};
