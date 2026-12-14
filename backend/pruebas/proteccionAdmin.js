const assert = require('assert').strict;
const db = require('../config/db');
const Usuario = require('../models/Usuario');
const auditoria = require('../services/auditoriaService');
const realtime = require('../services/realtime');

const originales = {
    transaccion: db.transaccion,
    porId: Usuario.porId,
    bloquearAdminsActivos: Usuario.bloquearAdminsActivos,
    actualizar: Usuario.actualizar,
    eliminar: Usuario.eliminar,
    registrar: auditoria.registrar,
    desconectarUsuario: realtime.desconectarUsuario,
};

let usuarios = [];
db.transaccion = async (fn) => fn({});
Usuario.porId = async (id) => usuarios.find((u) => u.id === Number(id)) || null;
Usuario.bloquearAdminsActivos = async () => usuarios
    .filter((u) => u.rol === 'admin' && u.activo)
    .map((u) => u.id);
Usuario.actualizar = async (_conn, id, cambios) => {
    Object.assign(usuarios.find((u) => u.id === Number(id)), cambios);
};
Usuario.eliminar = async (_conn, id) => {
    usuarios = usuarios.filter((u) => u.id !== Number(id));
};
auditoria.registrar = async () => {};
realtime.desconectarUsuario = () => {};

const usuarioService = require('../services/usuarioService');
const contexto = { usuario: { id: 99, nombre: 'Otro admin', rol: 'admin' } };
const admin = (id) => ({ id, nombre: `Admin ${id}`, correo: `admin${id}@example.com`, rol: 'admin', activo: true });

async function verificar() {
    try {
        const idsBloqueados = await originales.bloquearAdminsActivos({
            async query(sql) {
                assert.match(sql, /FOR UPDATE$/i, 'debe bloquear administradores activos en la transacción');
                return [[{ id: 1 }, { id: 2 }]];
            },
        });
        assert.deepEqual(idsBloqueados, [1, 2]);

        usuarios = [admin(1)];
        await assert.rejects(
            usuarioService.eliminar('1', contexto),
            (err) => err.status === 409,
            'debe rechazar la eliminación de un administrador',
        );
        assert.equal(usuarios.length, 1);
        assert.equal(usuarios[0].rol, 'admin');

        await assert.rejects(
            usuarioService.actualizar('1', { rol: 'recepcionista' }, contexto),
            (err) => err.status === 409,
            'debe rechazar degradar al único administrador activo',
        );
        assert.equal(usuarios[0].rol, 'admin');

        usuarios = [admin(1), admin(2)];
        await assert.rejects(
            usuarioService.eliminar('1', contexto),
            (err) => err.status === 409,
            'debe rechazar eliminar un administrador aunque exista otro',
        );
        assert.deepEqual(usuarios.map((u) => u.id), [1, 2]);

        usuarios.push({ id: 3, nombre: 'Recepción', correo: 'recepcion@example.com', rol: 'recepcionista', activo: true });
        await usuarioService.eliminar('3', contexto);
        assert.deepEqual(usuarios.map((u) => u.id), [1, 2]);

        console.log('Bloqueo de eliminación de admins y protección contra degradación del último: OK');
    } finally {
        db.transaccion = originales.transaccion;
        Usuario.porId = originales.porId;
        Usuario.bloquearAdminsActivos = originales.bloquearAdminsActivos;
        Usuario.actualizar = originales.actualizar;
        Usuario.eliminar = originales.eliminar;
        auditoria.registrar = originales.registrar;
        realtime.desconectarUsuario = originales.desconectarUsuario;
        await db.pool.end();
    }
}

verificar().catch((err) => {
    console.error(err);
    process.exitCode = 1;
});
