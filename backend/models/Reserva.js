const { pool } = require('../config/db');

const SELECT_RESERVA = `
    SELECT r.id, r.cliente_id AS clienteId, c.nombre AS cliente, c.cedula, c.correo,
           r.fecha_entrada AS fechaEntrada, r.fecha_salida AS fechaSalida,
           DATEDIFF(r.fecha_salida, r.fecha_entrada) AS noches,
           r.estado, r.total, r.usuario_id AS usuarioId, r.creado_por AS creadoPor, r.creado_en AS creadoEn
    FROM reservas r
    JOIN clientes c ON c.id = r.cliente_id`;

//agrega sus habitaciones
async function conHabitaciones(reservas, db = pool) {
    if (reservas.length === 0) return reservas;
    const [filas] = await db.query(
        `SELECT rh.reserva_id AS reservaId, h.id, h.numero, t.nombre AS tipo,
                rh.precio_noche AS precioNoche, rh.subtotal
         FROM reserva_habitaciones rh
         JOIN habitaciones h ON h.id = rh.habitacion_id
         JOIN tipos_habitacion t ON t.id = h.tipo_id
         WHERE rh.reserva_id IN (?) ORDER BY h.numero`, [reservas.map((r) => r.id)]);
    return reservas.map((r) => ({
        ...r,
        habitaciones: filas.filter((f) => f.reservaId === r.id).map(({ reservaId, ...h }) => h),
    }));
}

async function porId(id, db = pool) {
    const [filas] = await db.query(`${SELECT_RESERVA} WHERE r.id = ?`, [id]);
    return filas[0] ? (await conHabitaciones(filas, db))[0] : null;
}

//bloquea cualquier historial al preparar el borrado de su cliente
async function bloquearPorCliente(clienteId, db) {
    const [filas] = await db.query(
        'SELECT id FROM reservas WHERE cliente_id = ? LIMIT 1 FOR UPDATE', [clienteId]);
    return filas[0] || null;
}

//listado con filtros opcionales
async function listar({ estado, desde, hasta, clienteId, habitacionId, correo, limite = 200 } = {}, db = pool) {
    const condiciones = [];
    const valores = [];
    if (estado) { condiciones.push('r.estado IN (?)'); valores.push(estado); }
    if (desde) { condiciones.push('r.fecha_salida > ?'); valores.push(desde); }
    if (hasta) { condiciones.push('r.fecha_entrada < ?'); valores.push(hasta); }
    if (clienteId) { condiciones.push('r.cliente_id = ?'); valores.push(clienteId); }
    if (correo) { condiciones.push('c.correo = ?'); valores.push(correo); }
    if (habitacionId) {
        condiciones.push('r.id IN (SELECT reserva_id FROM reserva_habitaciones WHERE habitacion_id = ?)');
        valores.push(habitacionId);
    }
    const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
    const [filas] = await db.query(`${SELECT_RESERVA} ${where} ORDER BY r.fecha_entrada, r.id LIMIT ?`, [...valores, limite]);
    return conHabitaciones(filas, db);
}

//reservas vigentes
const vigentes = (correo, db = pool) => listar({ estado: ['activa', 'en_curso'], correo }, db);

//reservas que afectan hoy
async function actuales(hoy, db = pool) {
    const [filas] = await db.query(
        `SELECT r.id, rh.habitacion_id AS habitacionId, r.estado, c.nombre AS cliente, c.cedula,
                r.fecha_entrada AS fechaEntrada, r.fecha_salida AS fechaSalida
         FROM reservas r
         JOIN reserva_habitaciones rh ON rh.reserva_id = r.id
         JOIN clientes c ON c.id = r.cliente_id
         WHERE r.estado = 'en_curso'
            OR (r.estado = 'activa' AND r.fecha_entrada <= ? AND r.fecha_salida > ?)
         ORDER BY (r.estado = 'en_curso') DESC, r.id`, [hoy, hoy]);
    return filas;
}

//reserva para check-in
async function activaDeHoy(habitacionId, hoy, db = pool) {
    const [filas] = await db.query(
        `SELECT r.id FROM reservas r
         JOIN reserva_habitaciones rh ON rh.reserva_id = r.id
         WHERE rh.habitacion_id = ? AND r.estado = 'activa' AND r.fecha_entrada <= ? AND r.fecha_salida > ?
         ORDER BY r.id LIMIT 1`, [habitacionId, hoy, hoy]);
    return filas[0] ? filas[0].id : null;
}

//reserva para check-out
async function enCurso(habitacionId, db = pool) {
    const [filas] = await db.query(
        `SELECT r.id FROM reservas r
         JOIN reserva_habitaciones rh ON rh.reserva_id = r.id
         WHERE rh.habitacion_id = ? AND r.estado = 'en_curso' ORDER BY r.id DESC LIMIT 1`, [habitacionId]);
    return filas[0] ? filas[0].id : null;
}

async function idsHabitaciones(reservaId, db = pool) {
    const [filas] = await db.query('SELECT habitacion_id AS id FROM reserva_habitaciones WHERE reserva_id = ?', [reservaId]);
    return filas.map((f) => f.id);
}

//choque de fechas
async function buscarSolapamiento(db, habitacionIds, entrada, salida) {
    const [filas] = await db.query(
        `SELECT r.id, h.numero AS habitacion, r.fecha_entrada AS fechaEntrada, r.fecha_salida AS fechaSalida
         FROM reservas r
         JOIN reserva_habitaciones rh ON rh.reserva_id = r.id
         JOIN habitaciones h ON h.id = rh.habitacion_id
         WHERE rh.habitacion_id IN (?) AND r.estado IN ('activa','en_curso')
           AND r.fecha_entrada < ? AND r.fecha_salida > ?
         ORDER BY h.numero LIMIT 1`, [habitacionIds, salida, entrada]);
    return filas[0] || null;
}

//bloquear fila de reserva
async function bloquear(db, id) {
    const [filas] = await db.query('SELECT id, estado FROM reservas WHERE id = ? FOR UPDATE', [id]);
    return filas[0] || null;
}

async function crear(db, { clienteId, fechaEntrada, fechaSalida, total, usuarioId, creadoPor }) {
    const [res] = await db.query(
        `INSERT INTO reservas (cliente_id, fecha_entrada, fecha_salida, total, usuario_id, creado_por)
         VALUES (?, ?, ?, ?, ?, ?)`, [clienteId, fechaEntrada, fechaSalida, total, usuarioId, creadoPor]);
    return res.insertId;
}

async function agregarHabitacion(db, { reservaId, habitacionId, precioNoche, subtotal }) {
    await db.query(
        'INSERT INTO reserva_habitaciones (reserva_id, habitacion_id, precio_noche, subtotal) VALUES (?, ?, ?, ?)',
        [reservaId, habitacionId, precioNoche, subtotal]);
}

async function cambiarEstado(db, id, estado) {
    await db.query('UPDATE reservas SET estado = ? WHERE id = ?', [estado, id]);
}

//ingresos del hotel
async function ingresos(db = pool) {
    const [filas] = await db.query(
        `SELECT COALESCE(SUM(total), 0) AS total FROM reservas WHERE estado IN ('en_curso','finalizada')`);
    return Number(filas[0].total) || 0;
}

module.exports = {
    porId, listar, bloquearPorCliente, vigentes, actuales, activaDeHoy, enCurso, idsHabitaciones,
    buscarSolapamiento, bloquear, crear, agregarHabitacion, cambiarEstado, ingresos,
};
