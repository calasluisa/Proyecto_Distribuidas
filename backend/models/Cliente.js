const { pool } = require('../config/db');

//cuenta: google, correo o null
const SELECT_CLIENTE = `
    SELECT c.id, c.cedula, c.nombre, c.correo, c.telefono, c.creado_en AS creadoEn,
           (SELECT COUNT(*) FROM reservas r WHERE r.cliente_id = c.id) AS reservas,
           (SELECT CASE WHEN EXISTS (
                       SELECT 1 FROM auditoria a WHERE a.entidad = 'usuario' AND a.entidad_id = u.id
                       AND a.accion IN ('usuario_google_creado', 'login_google'))
                   THEN 'google' ELSE 'correo' END
            FROM usuarios u WHERE u.correo = c.correo AND u.rol = 'cliente' LIMIT 1) AS cuenta
    FROM clientes c`;

const normalizar = (c) => (c ? { ...c, vinculado: !!c.cuenta } : null);

//buscar cliente
async function listar(q, db = pool) {
    if (!q) {
        const [filas] = await db.query(`${SELECT_CLIENTE} ORDER BY c.nombre LIMIT 200`);
        return filas.map(normalizar);
    }
    const patron = `%${q}%`;
    const [filas] = await db.query(
        `${SELECT_CLIENTE} WHERE c.cedula LIKE ? OR c.nombre LIKE ? OR c.correo LIKE ? ORDER BY c.nombre LIMIT 200`,
        [patron, patron, patron]);
    return filas.map(normalizar);
}

async function porId(id, db = pool) {
    const [filas] = await db.query(`${SELECT_CLIENTE} WHERE c.id = ?`, [id]);
    return normalizar(filas[0]);
}

async function porCedula(cedula, db = pool) {
    const [filas] = await db.query(`${SELECT_CLIENTE} WHERE c.cedula = ?`, [cedula]);
    return normalizar(filas[0]);
}

//perfil por correo
async function porCorreo(correo, db = pool) {
    const [filas] = await db.query(`${SELECT_CLIENTE} WHERE LOWER(c.correo) = LOWER(?) ORDER BY c.id LIMIT 1`, [correo]);
    return normalizar(filas[0]);
}

//bloquear fila del cliente
async function bloquear(db, id) {
    const [filas] = await db.query('SELECT id FROM clientes WHERE id = ? FOR UPDATE', [id]);
    return filas[0] || null;
}

async function crear(db, { cedula, nombre, correo, telefono = '' }) {
    const [res] = await db.query(
        'INSERT INTO clientes (cedula, nombre, correo, telefono) VALUES (?, ?, ?, ?)', [cedula, nombre, correo, telefono]);
    return res.insertId;
}

async function actualizar(db, id, { cedula, nombre, correo, telefono }) {
    await db.query('UPDATE clientes SET cedula = ?, nombre = ?, correo = ?, telefono = ? WHERE id = ?',
        [cedula, nombre, correo, telefono, id]);
}

async function actualizarTelefono(db, id, telefono) {
    await db.query('UPDATE clientes SET telefono = ? WHERE id = ?', [telefono, id]);
}

async function eliminar(db, id) {
    await db.query('DELETE FROM clientes WHERE id = ?', [id]);
}

module.exports = { listar, porId, porCedula, porCorreo, bloquear, crear, actualizar, actualizarTelefono, eliminar };
