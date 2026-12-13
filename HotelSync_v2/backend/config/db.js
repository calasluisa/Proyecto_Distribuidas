const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const mysql = require('mysql2/promise');
const logger = require('../logger').modulo('db');

//pool de conexiones a MySQL
const pool = mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'hotelsync_db',
    waitForConnections: true,
    connectionLimit: 10,
    //necesario en MySQL 8
    allowPublicKeyRetrieval: true,
    dateStrings: true,      //fechas como texto
    decimalNumbers: true,   //los DECIMAL llegan como numeros
});

const NIVELES = ['READ UNCOMMITTED', 'READ COMMITTED', 'REPEATABLE READ', 'SERIALIZABLE'];
//errores que se reintentan
const REINTENTABLES = ['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'];
const MAX_INTENTOS = 3;

//transaccion con commit/rollback
async function transaccion(fn, { aislamiento } = {}) {
    if (aislamiento && !NIVELES.includes(aislamiento)) throw new Error(`Nivel de aislamiento inválido: ${aislamiento}`);

    for (let intento = 1; ; intento++) {
        const conn = await pool.getConnection();
        try {
            //nivel de aislamiento
            if (aislamiento) await conn.query(`SET TRANSACTION ISOLATION LEVEL ${aislamiento}`);
            await conn.beginTransaction();
            const resultado = await fn(conn);
            await conn.commit();
            return resultado;
        } catch (err) {
            await conn.rollback();
            //reintento por interbloqueo
            if (REINTENTABLES.includes(err.code) && intento < MAX_INTENTOS) {
                logger.warn('Transacción reintentada por bloqueo en la base', { codigo: err.code, intento });
                continue;
            }
            throw err;
        } finally {
            conn.release();
        }
    }
}

module.exports = { pool, transaccion };
