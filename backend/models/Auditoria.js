const { pool } = require('../config/db');

const SELECT_AUDITORIA = `
    SELECT id, accion, entidad, entidad_id AS entidadId, descripcion, detalle,
           usuario_id AS usuarioId, usuario, ip, creado_en AS creadoEn
    FROM auditoria`;

//entidades del panel
const ENTIDADES_PANEL = ['reserva', 'habitacion', 'sistema'];

const parsear = (fila) => (fila ? { ...fila, detalle: fila.detalle ? JSON.parse(fila.detalle) : null } : null);

//usar conexion de la transaccion
async function registrar(db, { accion, entidad, entidadId = null, descripcion, detalle = null, usuarioId = null, usuario = '', ip = '' }) {
    const [res] = await db.query(
        `INSERT INTO auditoria (accion, entidad, entidad_id, descripcion, detalle, usuario_id, usuario, ip)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [accion, entidad, entidadId, descripcion.slice(0, 255), detalle ? JSON.stringify(detalle) : null, usuarioId, usuario, ip]);
    const [filas] = await db.query(`${SELECT_AUDITORIA} WHERE id = ?`, [res.insertId]);
    return parsear(filas[0]);
}

//ultimos eventos
async function ultimosPanel(cantidad = 20, db = pool) {
    const [filas] = await db.query(
        `${SELECT_AUDITORIA} WHERE entidad IN (?) ORDER BY id DESC LIMIT ?`, [ENTIDADES_PANEL, cantidad]);
    return filas.map(parsear);
}

//consulta completa para el administrador
async function buscar({ entidad, entidadId, accion, usuarioId, desde, hasta, limite = 100 } = {}, db = pool) {
    const condiciones = [];
    const valores = [];
    if (entidad) { condiciones.push('entidad = ?'); valores.push(entidad); }
    if (entidadId) { condiciones.push('entidad_id = ?'); valores.push(entidadId); }
    if (accion) { condiciones.push('accion = ?'); valores.push(accion); }
    if (usuarioId) { condiciones.push('usuario_id = ?'); valores.push(usuarioId); }
    if (desde) { condiciones.push('creado_en >= ?'); valores.push(desde); }
    if (hasta) { condiciones.push('creado_en < DATE_ADD(?, INTERVAL 1 DAY)'); valores.push(hasta); }
    const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
    const [filas] = await db.query(`${SELECT_AUDITORIA} ${where} ORDER BY id DESC LIMIT ?`, [...valores, limite]);
    return filas.map(parsear);
}

//acciones registradas
async function acciones(db = pool) {
    const [filas] = await db.query('SELECT DISTINCT accion FROM auditoria ORDER BY accion');
    return filas.map((f) => f.accion);
}

module.exports = { registrar, ultimosPanel, buscar, acciones, ENTIDADES_PANEL };
