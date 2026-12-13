const { pool } = require('../config/db');

//sin hash por defecto
const SELECT_USUARIO = `
    SELECT id, nombre, correo, rol, activo,
           contrasena_configurada AS contrasenaConfigurada,
           creado_en AS creadoEn
    FROM usuarios`;

const normalizar = (u) => (u ? {
    ...u,
    activo: !!u.activo,
    contrasenaConfigurada: !!u.contrasenaConfigurada,
} : null);

async function listar(db = pool) {
    const [filas] = await db.query(`${SELECT_USUARIO} ORDER BY rol, nombre`);
    return filas.map(normalizar);
}

async function porId(id, db = pool) {
    const [filas] = await db.query(`${SELECT_USUARIO} WHERE id = ?`, [id]);
    return normalizar(filas[0]);
}

async function porCorreoConHash(correo, db = pool) {
    const [filas] = await db.query(
        `SELECT id, nombre, correo, rol, activo, contrasena_configurada AS contrasenaConfigurada,
                password_hash AS passwordHash
         FROM usuarios WHERE correo = ?`, [correo]);
    return normalizar(filas[0]);
}

async function crear(db, { nombre, correo, passwordHash, rol, contrasenaConfigurada = 1 }) {
    const [res] = await db.query(
        `INSERT INTO usuarios (nombre, correo, password_hash, rol, contrasena_configurada)
         VALUES (?, ?, ?, ?, ?)`, [nombre, correo, passwordHash, rol, contrasenaConfigurada]);
    return res.insertId;
}

//actualiza solo los campos enviados
async function actualizar(db, id, cambios) {
    const columnas = {
        nombre: 'nombre', correo: 'correo', rol: 'rol', activo: 'activo',
        passwordHash: 'password_hash', contrasenaConfigurada: 'contrasena_configurada',
    };
    const sets = [];
    const valores = [];
    for (const [campo, columna] of Object.entries(columnas)) {
        if (cambios[campo] !== undefined) { sets.push(`${columna} = ?`); valores.push(cambios[campo]); }
    }
    if (sets.length === 0) return;
    await db.query(`UPDATE usuarios SET ${sets.join(', ')} WHERE id = ?`, [...valores, id]);
}

async function eliminar(db, id) {
    await db.query('DELETE FROM usuarios WHERE id = ?', [id]);
}

async function contarAdminsActivos(db = pool) {
    const [filas] = await db.query("SELECT COUNT(*) AS n FROM usuarios WHERE rol = 'admin' AND activo = 1");
    return filas[0].n;
}

module.exports = { listar, porId, porCorreoConHash, crear, actualizar, eliminar, contarAdminsActivos };
