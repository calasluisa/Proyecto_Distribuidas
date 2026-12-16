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

async function listarPersonal(db = pool) {
    const [filas] = await db.query(`${SELECT_USUARIO} WHERE rol <> 'cliente' ORDER BY rol, nombre`);
    return filas.map(normalizar);
}

//origen y perfil vinculado
async function listarClientes(db = pool) {
    const [filas] = await db.query(`
        SELECT u.id, u.nombre, u.correo, u.rol, u.activo, u.contrasena_configurada AS contrasenaConfigurada,
               u.creado_en AS creadoEn,
               EXISTS(SELECT 1 FROM auditoria a WHERE a.entidad = 'usuario' AND a.entidad_id = u.id
                      AND a.accion = 'usuario_google_creado') AS creadoConGoogle,
               EXISTS(SELECT 1 FROM auditoria a WHERE a.entidad = 'usuario' AND a.entidad_id = u.id
                      AND a.accion = 'login_google') AS usaGoogle,
               (SELECT c.cedula FROM clientes c WHERE LOWER(c.correo) = LOWER(u.correo) ORDER BY c.id LIMIT 1) AS cedula
        FROM usuarios u WHERE u.rol = 'cliente' ORDER BY u.nombre`);
    return filas.map((f) => ({ ...normalizar(f), creadoConGoogle: !!f.creadoConGoogle, usaGoogle: !!f.usaGoogle }));
}

async function buscarClientesSinFicha(q, db = pool) {
    const patron = `%${q}%`;
    const [filas] = await db.query(`
        SELECT u.id, u.nombre, u.correo, u.activo,
               EXISTS(SELECT 1 FROM auditoria a WHERE a.entidad = 'usuario' AND a.entidad_id = u.id
                      AND a.accion = 'usuario_google_creado') AS creadoConGoogle,
               EXISTS(SELECT 1 FROM auditoria a WHERE a.entidad = 'usuario' AND a.entidad_id = u.id
                      AND a.accion = 'login_google') AS usaGoogle
        FROM usuarios u
        WHERE u.rol = 'cliente'
          AND (u.nombre LIKE ? OR u.correo LIKE ?)
          AND NOT EXISTS (SELECT 1 FROM clientes c WHERE LOWER(c.correo) = LOWER(u.correo))
        ORDER BY u.nombre LIMIT 50`, [patron, patron]);
    return filas.map((f) => ({
        ...f,
        activo: !!f.activo,
        creadoConGoogle: !!f.creadoConGoogle,
        usaGoogle: !!f.usaGoogle,
    }));
}

async function hashDe(id, db = pool) {
    const [filas] = await db.query('SELECT password_hash AS passwordHash FROM usuarios WHERE id = ?', [id]);
    return filas[0] ? filas[0].passwordHash : null;
}

//ya entro con Google
async function usoGoogle(id, db = pool) {
    const [filas] = await db.query(
        "SELECT 1 FROM auditoria WHERE entidad = 'usuario' AND entidad_id = ? AND accion = 'login_google' LIMIT 1", [id]);
    return filas.length > 0;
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

//serializa cambios de administradores dentro de una transaccion
async function bloquearAdminsActivos(db) {
    const [filas] = await db.query(
        "SELECT id FROM usuarios WHERE rol = 'admin' AND activo = 1 ORDER BY id FOR UPDATE");
    return filas.map((fila) => fila.id);
}

module.exports = {
    listar, listarPersonal, listarClientes, buscarClientesSinFicha, porId, porCorreoConHash, hashDe, usoGoogle,
    crear, actualizar, eliminar, contarAdminsActivos, bloquearAdminsActivos,
};
