// Pruebas: npm run probar
// requiere el servidor encendido
const { io } = require('socket.io-client');

const URL = process.env.URL || 'http://127.0.0.1:3000';
const CLAVE_RECEP = process.env.CLAVE_RECEP || 'Recep123*';
const CLAVE_ADMIN = process.env.CLAVE_ADMIN || 'Admin123*';

let correctas = 0;
let fallidas = 0;
const creadas = [];
const sockets = [];

function comprobar(descripcion, condicion, detalle = '') {
    if (condicion) { correctas++; console.log(`  [OK]    ${descripcion}`); }
    else { fallidas++; console.log(`  [FALLA] ${descripcion} ${detalle}`); }
}

//peticion a la API
async function api(token, metodo, ruta, cuerpo) {
    const res = await fetch(`${URL}/api${ruta}`, {
        method: metodo,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
    });
    const body = await res.json().catch(() => ({}));
    return { status: res.status, body };
}

async function login(correo, contrasena) {
    const r = await api(null, 'POST', '/auth/login', { correo, contrasena });
    if (r.status !== 200) throw new Error(`No se pudo iniciar sesión como ${correo}: ${r.body.message}`);
    return r.body.token;
}

function conectar(token, ruta = '') {
    return new Promise((resolve, reject) => {
        const socket = io(URL + ruta, { transports: ['websocket'], auth: { token }, reconnection: false });
        sockets.push(socket);
        socket.once('init', (estado) => resolve({ socket, estado }));
        socket.once('connect_error', reject);
    });
}

const emitir = (cliente, evento, datos) => cliente.socket.timeout(5000).emitWithAck(evento, datos);
const esperar = (cliente, evento, ms = 2000) => new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), ms);
    cliente.socket.once(evento, (d) => { clearTimeout(t); resolve(d); });
});

function sumarDias(fecha, n) {
    const d = new Date(fecha + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
}

let secuenciaCedula = Math.floor(Math.random() * 900000);
const cedulaDePrueba = () => `9${String(secuenciaCedula++).padStart(9, '0')}`;
const reserva = (habitacionIds, entrada, salida) => ({
    habitacionIds, fechaEntrada: entrada, fechaSalida: salida,
    cliente: (() => { const c = cedulaDePrueba(); return { cedula: c, nombre: 'Cliente de Prueba', correo: `prueba${c}@correo.com` }; })(),
});
const registrar = (r) => { if (r.status === 201) creadas.push(r.body.reserva.id); return r; };

async function main() {
    console.log(`Servidor: ${URL}`);

    console.log('\n1. Autenticación y roles (JWT)');
    const sinToken = await api(null, 'GET', '/habitaciones');
    comprobar('sin token: 401', sinToken.status === 401, sinToken.status);
    const tokenFalso = await api('abc.def.ghi', 'GET', '/habitaciones');
    comprobar('token falso: 401', tokenFalso.status === 401, tokenFalso.status);
    const malas = await api(null, 'POST', '/auth/login', { correo: 'ana@hotelsync.com', contrasena: 'incorrecta' });
    comprobar('credenciales incorrectas: 401 con mensaje genérico', malas.status === 401 && malas.body.message === 'Credenciales inválidas');
    const [tAna, tCarla, tAdmin] = await Promise.all([
        login('ana@hotelsync.com', CLAVE_RECEP), login('carla@hotelsync.com', CLAVE_RECEP), login('admin@hotelsync.com', CLAVE_ADMIN),
    ]);
    comprobar('login correcto de 2 recepcionistas y 1 admin', !!(tAna && tCarla && tAdmin));
    const prohibido = await api(tAna, 'GET', '/usuarios');
    comprobar('recepcionista en /api/usuarios: 403', prohibido.status === 403, prohibido.status);
    const permitido = await api(tAdmin, 'GET', '/usuarios');
    comprobar('admin en /api/usuarios: 200', permitido.status === 200, permitido.status);

    console.log('\n2. Formato de errores y validaciones');
    const mala = await api(tAna, 'POST', '/reservas', { habitacionIds: [1], cliente: { cedula: '123' }, fechaEntrada: 'ayer' });
    const b = mala.body;
    comprobar('datos inválidos: 400', mala.status === 400, mala.status);
    comprobar('respuesta con status, error, message, timestamp y path', b.status === 400 && b.error === 'Bad Request' && !!b.message && !!b.timestamp && !!b.path);
    comprobar('incluye el detalle por campo', Array.isArray(b.detalles) && b.detalles.some((d) => d.campo === 'cliente.cedula'));
    const inexistente = await api(tAna, 'GET', '/reservas/999999');
    comprobar('reserva inexistente: 404', inexistente.status === 404, inexistente.status);

    const A = await conectar(tAna);
    const B = await conectar(tCarla);
    const C = await conectar(tAdmin);
    const hoy = A.estado.hoy;
    const hab = (n) => A.estado.habitaciones.find((h) => h.numero === n).id;
    const base = 400 + Math.floor(Math.random() * 2000);   //fechas lejanas
    const f1 = sumarDias(hoy, base);
    const f2 = sumarDias(hoy, base + 2);

    console.log('\n3. Seis peticiones simultáneas a la MISMA habitación y fechas');
    const tokens = [tAna, tCarla, tAdmin, tAna, tCarla, tAdmin];
    const resultados = (await Promise.all(tokens.map((t) => api(t, 'POST', '/reservas', reserva([hab('201')], f1, f2))))).map(registrar);
    const estados = resultados.map((r) => r.status);
    comprobar('exactamente 1 se acepta (201)', estados.filter((s) => s === 201).length === 1, JSON.stringify(estados));
    comprobar('las otras 5 reciben 409 con el motivo', estados.filter((s) => s === 409).length === 5 &&
        resultados.filter((r) => r.status === 409).every((r) => /ya está reservada/.test(r.body.message)));

    console.log('\n4. Atomicidad: reserva de dos habitaciones donde una ya está ocupada');
    const libre = hab('204');
    const fallo = await api(tCarla, 'POST', '/reservas', reserva([libre, hab('201')], f1, f2));
    comprobar('se rechaza toda la reserva (409)', fallo.status === 409, fallo.status);
    const rastro = await api(tCarla, 'GET', `/reservas?habitacionId=${libre}&desde=${f1}&hasta=${f2}&estado=activa`);
    comprobar('la habitación libre NO quedó reservada (no hay datos a medias)', rastro.status === 200 && rastro.body.length === 0, JSON.stringify(rastro.body).slice(0, 80));
    const doble = registrar(await api(tCarla, 'POST', '/reservas', reserva([libre, hab('202')], f1, f2)));
    comprobar('una reserva con 2 habitaciones libres se acepta con total sumado',
        doble.status === 201 && doble.body.reserva.habitaciones.length === 2 &&
        doble.body.reserva.total === doble.body.reserva.habitaciones.reduce((s, h) => s + h.subtotal, 0), doble.body.message);

    console.log('\n5. Reglas de fechas (solapamiento)');
    const adyacente = registrar(await api(tAna, 'POST', '/reservas', reserva([hab('201')], f2, sumarDias(f2, 2))));
    comprobar('se acepta una reserva que empieza el día que otra termina', adyacente.status === 201, adyacente.body.message);
    const cruce = await api(tCarla, 'POST', '/reservas', reserva([hab('201')], sumarDias(f1, -1), sumarDias(f1, 1)));
    comprobar('se rechaza una reserva que se cruza parcialmente', cruce.status === 409, cruce.body.message);
    const pasada = await api(tAna, 'POST', '/reservas', reserva([hab('302')], sumarDias(hoy, -2), hoy));
    comprobar('se rechaza una fecha de entrada anterior a hoy', pasada.status === 400, pasada.body.message);

    console.log('\n6. Apartado temporal (WebSocket) mientras se llena el formulario');
    const b1 = await emitir(A, 'bloquear-habitacion', hab('302'));
    comprobar('Ana aparta la habitación 302', b1.ok, b1.error);
    const b2 = await emitir(B, 'bloquear-habitacion', hab('302'));
    comprobar('Carla no puede apartarla', !b2.ok && /siendo reservada por Ana/.test(b2.error), b2.error);
    const rb = await api(tCarla, 'POST', '/reservas', reserva([hab('302')], f1, f2));
    comprobar('Carla tampoco puede reservarla por la API (409)', rb.status === 409 && /siendo reservada por Ana/.test(rb.body.message), rb.body.message);
    const avisoLibre = esperar(B, 'habitacion-desbloqueada');
    await emitir(A, 'desbloquear-habitacion', hab('302'));
    comprobar('al liberarla, Carla recibe el aviso en tiempo real', (await avisoLibre) !== null);

    console.log('\n7. Tiempo real');
    const avisoReserva = esperar(C, 'reserva-creada');
    const avisoEvento = esperar(C, 'evento-nuevo');
    const nueva = registrar(await api(tAna, 'POST', '/reservas', reserva([hab('302')], f1, f2)));
    const recibido = await avisoReserva;
    comprobar('el admin recibe la reserva creada por Ana', recibido && recibido.reserva.id === (nueva.body.reserva && nueva.body.reserva.id));
    comprobar('y el evento de la actividad en vivo', (await avisoEvento) !== null);
    const intruso = await new Promise((resolve) => {
        const s = io(URL, { transports: ['websocket'], auth: { token: 'falso' }, reconnection: false });
        s.once('connect', () => { s.disconnect(); resolve(false); });
        s.once('connect_error', () => resolve(true));
    });
    comprobar('un WebSocket sin token válido es rechazado', intruso);

    console.log('\n8. Cancelación');
    const c1 = await api(tAna, 'PATCH', `/reservas/${nueva.body.reserva.id}/cancelar`, { motivo: 'prueba' });
    const c2 = await api(tAna, 'PATCH', `/reservas/${nueva.body.reserva.id}/cancelar`, {});
    comprobar('se cancela una reserva activa y no se puede cancelar dos veces', c1.status === 200 && c2.status === 409, `${c1.status} ${c2.status}`);

    console.log('\n9. Auditoría y logs (admin)');
    const aud = await api(tAdmin, 'GET', `/admin/auditoria?entidad=reserva&entidadId=${nueva.body.reserva.id}`);
    const acciones = aud.status === 200 ? aud.body.map((a) => a.accion) : [];
    comprobar('la reserva tiene su registro de creación y de cancelación', acciones.includes('crear') && acciones.includes('cancelar'), JSON.stringify(acciones));
    const logs = await api(tAdmin, 'GET', '/admin/logs/resumen');
    comprobar('el resumen de logs responde con conteo por nivel', logs.status === 200 && !!logs.body.porNivel, logs.status);
    const logsRecep = await api(tAna, 'GET', '/admin/logs/resumen');
    comprobar('un recepcionista no puede ver los logs (403)', logsRecep.status === 403, logsRecep.status);
    const soloWarn = await api(tAdmin, 'GET', `/admin/logs?dia=${logs.body.dia}&nivel=warn`);
    comprobar('el filtro de nivel es exacto (solo warn, sin error)', soloWarn.status === 200 && soloWarn.body.entradas.length > 0
        && soloWarn.body.entradas.every((e) => e.level === 'warn'), soloWarn.body.total);
    const porModulo = await api(tAdmin, 'GET', `/admin/logs?dia=${logs.body.dia}&modulo=auditoria`);
    comprobar('se filtra por módulo', porModulo.status === 200 && porModulo.body.entradas.every((e) => e.modulo === 'auditoria'), porModulo.body.total);
    const diaMalo = await api(tAdmin, 'GET', '/admin/logs?dia=../../etc');
    const diaSinLogs = await api(tAdmin, 'GET', '/admin/logs?dia=2000-01-01');
    comprobar('un día inválido da 400 y uno sin archivo da 404', diaMalo.status === 400 && diaSinLogs.status === 404, `${diaMalo.status}/${diaSinLogs.status}`);

    console.log('\n10. Pantalla pública');
    const pub = await api(null, 'GET', '/publico/disponibilidad');
    comprobar('la disponibilidad se consulta sin token', pub.status === 200 && Number.isInteger(pub.body.disponibles), pub.status);
    comprobar('no expone datos de clientes ni reservas', !/cliente|cedula|correo|reserva/i.test(JSON.stringify(pub.body)));
    const P = await new Promise((resolve, reject) => {
        const s = io(`${URL}/publico`, { transports: ['websocket'], reconnection: false });
        sockets.push(s);
        s.once('disponibilidad', (d) => resolve({ socket: s, datos: d }));
        s.once('connect_error', reject);
    });
    const antes = P.datos.disponibles;
    const libre303 = A.estado.habitaciones.find((h) => h.numero === '303');
    const cambioPub = esperar(P, 'disponibilidad', 3000);
    const mant = await api(tAna, 'PATCH', `/habitaciones/${libre303.id}/estado`, { accion: libre303.estado === 'disponible' ? 'mantenimiento-on' : 'mantenimiento-off' });
    const nuevo = await cambioPub;
    comprobar('el canal público recibe el nuevo conteo al cambiar una habitación', mant.status === 200 && nuevo && nuevo.disponibles !== antes,
        `${antes} -> ${nuevo && nuevo.disponibles}`);
    await api(tAna, 'PATCH', `/habitaciones/${libre303.id}/estado`, { accion: libre303.estado === 'disponible' ? 'mantenimiento-off' : 'mantenimiento-on' });

    console.log('\n11. Eliminar usuarios');
    const correoTmp = `temporal${Date.now()}@hotelsync.com`;
    const tmp = await api(tAdmin, 'POST', '/usuarios', { nombre: 'Usuario Temporal', correo: correoTmp, contrasena: 'Tempo!26', rol: 'recepcionista' });
    comprobar('el admin crea una cuenta del personal', tmp.status === 201 && tmp.body.rol === 'recepcionista', tmp.body.message);
    const tTmp = await login(correoTmp, 'Tempo!26');
    const recBorra = await api(tAna, 'DELETE', `/usuarios/${tmp.body.id}`);
    comprobar('un recepcionista no puede eliminar usuarios (403)', recBorra.status === 403, recBorra.status);
    const borrado = await api(tAdmin, 'DELETE', `/usuarios/${tmp.body.id}`);
    comprobar('el admin elimina al usuario', borrado.status === 200, borrado.body.message);
    const tokenViejo = await api(tTmp, 'GET', '/auth/perfil');
    comprobar('el token del usuario eliminado deja de servir (401)', tokenViejo.status === 401, tokenViejo.status);
    const perfilAdmin = await api(tAdmin, 'GET', '/auth/perfil');
    const autoBorrado = await api(tAdmin, 'DELETE', `/usuarios/${perfilAdmin.body.id}`);
    comprobar('el admin no puede eliminarse a sí mismo (409)', autoBorrado.status === 409, autoBorrado.status);

    console.log('\n12. Cédula de un cliente ya registrado');
    const cedRep = cedulaDePrueba();
    const sfx = Date.now();
    const datosRep = (nombre, correo, extra = {}) => ({
        habitacionIds: [hab('204')], ...extra,
        cliente: { cedula: cedRep, nombre, correo },
    });
    const fechasRep = (k) => ({ fechaEntrada: sumarDias(f2, 10 + k * 3), fechaSalida: sumarDias(f2, 11 + k * 3) });
    const r1 = registrar(await api(tAna, 'POST', '/reservas', datosRep('Laura Mena', `laura${sfx}@correo.com`, fechasRep(0))));
    comprobar('se registra un cliente nuevo', r1.status === 201, r1.body.message);
    const r2 = registrar(await api(tAna, 'POST', '/reservas', datosRep('laura  mená', `LAURA${sfx}@correo.com`, fechasRep(1))));
    comprobar('mismos datos (sin importar tildes o mayúsculas) no piden confirmar', r2.status === 201, r2.body.message);
    const r3 = await api(tCarla, 'POST', '/reservas', datosRep('Jorge Paz', `jorge${sfx}@correo.com`, fechasRep(2)));
    comprobar('otro nombre con la misma cédula: 409 CLIENTE_EXISTENTE', r3.status === 409 && r3.body.codigo === 'CLIENTE_EXISTENTE'
        && r3.body.datos.registrado.nombre === 'Laura Mena' && r3.body.datos.diferencias.includes('nombre'), JSON.stringify(r3.body).slice(0, 120));
    const sigue = await api(tAna, 'GET', `/clientes?cedula=${cedRep}`);
    comprobar('los datos del cliente no se tocaron', sigue.body.datos ? false : sigue.body[0].nombre === 'Laura Mena', JSON.stringify(sigue.body).slice(0, 80));
    const r4 = await api(tCarla, 'POST', '/reservas', datosRep('Laura Mena Ruiz', `laura.mena${sfx}@correo.com`, { ...fechasRep(3), actualizarCliente: true }));
    const intacto = await api(tAna, 'GET', `/clientes?cedula=${cedRep}`);
    comprobar('desde una reserva nunca se modifican datos (aun con actualizarCliente)', r4.status === 409 && intacto.body[0].nombre === 'Laura Mena', r4.status);
    const correoAjeno = await api(tAna, 'POST', '/reservas', {
        habitacionIds: [hab('204')], ...fechasRep(4), cliente: { cedula: cedulaDePrueba(), nombre: 'Otra Persona', correo: `laura${sfx}@correo.com` } });
    comprobar('un cliente nuevo no puede usar el correo de otro (409)', correoAjeno.status === 409 && /ya pertenece/.test(correoAjeno.body.message), correoAjeno.body.message);

    console.log('\n13. Edición de clientes y cambios sensibles');
    const laura = intacto.body[0];
    const baseLaura = { cedula: laura.cedula, nombre: laura.nombre, correo: laura.correo, telefono: laura.telefono };
    const sinMotivo = await api(tAna, 'PUT', `/clientes/${laura.id}`, { ...baseLaura, nombre: 'Laura Mena Ruiz' });
    comprobar('cambiar el nombre sin motivo: 400', sinMotivo.status === 400, sinMotivo.body.message);
    const pendAntes = (await api(tAdmin, 'GET', '/admin/cambios-sensibles')).body.pendientes;
    const conMotivo = await api(tAna, 'PUT', `/clientes/${laura.id}`, { ...baseLaura, nombre: 'Laura Mena Ruiz', motivo: 'Faltaba el segundo apellido' });
    comprobar('con motivo se guarda el cambio', conMotivo.status === 200 && conMotivo.body.nombre === 'Laura Mena Ruiz', conMotivo.body.message);
    const cs = await api(tAdmin, 'GET', '/admin/cambios-sensibles');
    const miCambio = cs.body.cambios && cs.body.cambios.find((c) => c.clienteId === laura.id);
    comprobar('el admin lo ve como pendiente con su motivo', cs.body.pendientes === pendAntes + 1 && miCambio && miCambio.detalle.motivo === 'Faltaba el segundo apellido');
    const csRecep = await api(tAna, 'GET', '/admin/cambios-sensibles');
    comprobar('un recepcionista no ve el apartado (403)', csRecep.status === 403, csRecep.status);
    const rev1 = await api(tAdmin, 'PATCH', `/admin/cambios-sensibles/${miCambio.id}/revisado`);
    const rev2 = await api(tAdmin, 'PATCH', `/admin/cambios-sensibles/${miCambio.id}/revisado`);
    comprobar('el admin lo marca como revisado y no se revisa dos veces', rev1.status === 200 && rev1.body.pendientes === pendAntes && rev2.status === 409, `${rev1.status} ${rev2.status}`);
    const tel = await api(tAna, 'PUT', `/clientes/${laura.id}`, { ...baseLaura, nombre: 'Laura Mena Ruiz', telefono: '0987654321' });
    const pendTel = (await api(tAdmin, 'GET', '/admin/cambios-sensibles')).body.pendientes;
    comprobar('cambiar solo el teléfono no pide motivo ni notifica', tel.status === 200 && pendTel === pendAntes, tel.body.message);
    const porAdmin = await api(tAdmin, 'PUT', `/clientes/${laura.id}`, { ...baseLaura, nombre: 'Laura Mena', telefono: '0987654321', motivo: 'Corrección del administrador' });
    const pendAdmin = (await api(tAdmin, 'GET', '/admin/cambios-sensibles')).body.pendientes;
    comprobar('un cambio hecho por el admin no se notifica a sí mismo', porAdmin.status === 200 && pendAdmin === pendAntes, porAdmin.body.message);

    console.log('\n14. Perfil fijo del cliente');
    const correoCli = `cliente${Date.now()}@correo.com`;
    const reg = await api(null, 'POST', '/auth/registro', { nombre: 'Cliente Prueba', correo: correoCli, contrasena: 'Cliente#26' });
    const tCli = reg.body.token;
    const sinPerfil = await api(tCli, 'GET', '/perfil');
    comprobar('antes de reservar no tiene perfil', sinPerfil.status === 200 && sinPerfil.body.perfil === null, JSON.stringify(sinPerfil.body));
    const cedCli = cedulaDePrueba();
    const datosCli = (nombre, extra = {}) => ({ habitacionIds: [hab('204')], ...fechasRep(5), ...extra, cliente: { cedula: cedCli, nombre, correo: 'otro@correo.com' } });
    const primera = registrar(await api(tCli, 'POST', '/reservas', datosCli('Diego Ríos')));
    const conPerfil = await api(tCli, 'GET', '/perfil');
    comprobar('la primera reserva crea su perfil con su correo de cuenta', primera.status === 201 && conPerfil.body.perfil.cedula === cedCli && conPerfil.body.perfil.correo === correoCli, primera.body.message);
    const otroNombre = await api(tCli, 'POST', '/reservas', datosCli('Diego Ríos Paz', fechasRep(6)));
    comprobar('no puede reservar con otro nombre (409 PERFIL_FIJO)', otroNombre.status === 409 && otroNombre.body.codigo === 'PERFIL_FIJO', otroNombre.status);
    const cambiaNombre = await api(tCli, 'PUT', '/perfil', { nombre: 'Otro Nombre' });
    comprobar('desde su perfil no puede cambiar el nombre (400)', cambiaNombre.status === 400, cambiaNombre.status);
    const cambiaTel = await api(tCli, 'PUT', '/perfil', { telefono: '0991234567' });
    comprobar('sí puede cambiar su teléfono', cambiaTel.status === 200 && cambiaTel.body.perfil.telefono === '0991234567', cambiaTel.body.message);
    const recepCorreo = await api(tAna, 'PUT', `/clientes/${conPerfil.body.perfil.id}`, {
        cedula: cedCli, nombre: 'Diego Ríos', correo: 'nuevo@correo.com', telefono: '0991234567' });
    comprobar('recepción no puede cambiar el correo de una cuenta en línea (409)', recepCorreo.status === 409, recepCorreo.status);
    const fichaCli = (await api(tAna, 'GET', `/clientes/${conPerfil.body.perfil.id}`)).body;
    comprobar('un cliente registrado con correo no sale como cuenta Google', fichaCli.cuenta === 'correo' && fichaCli.vinculado === true, fichaCli.cuenta);
    const ajena = await api(tCli, 'GET', '/clientes');
    comprobar('un cliente no accede a la lista de clientes (403)', ajena.status === 403, ajena.status);
    await api(tAdmin, 'DELETE', `/usuarios/${reg.body.usuario.id}`);

    console.log('\n15. Gestión de habitaciones');
    const crearRecep = await api(tAna, 'POST', '/habitaciones', { pisoId: 1, tipoId: 1 });
    comprobar('un recepcionista no crea habitaciones (403)', crearRecep.status === 403, crearRecep.status);
    const g = (await api(tAdmin, 'GET', '/habitaciones/gestion')).body;
    const piso3 = g.pisos.find((p) => p.numero === 3);
    const [n1, n2] = await Promise.all([
        api(tAdmin, 'POST', '/habitaciones', { pisoId: piso3.id, tipoId: 1 }),
        api(tAdmin, 'POST', '/habitaciones', { pisoId: piso3.id, tipoId: 2 }),
    ]);
    const numerosNuevos = [n1.body.numero, n2.body.numero];
    comprobar('el número se genera solo (piso + siguiente libre)', n1.status === 201 && numerosNuevos.includes(piso3.siguiente), numerosNuevos.join(', '));
    comprobar('dos altas a la vez en el mismo piso reciben números distintos', n2.status === 201 && numerosNuevos[0] !== numerosNuevos[1], numerosNuevos.join(', '));
    const conNumero = await api(tAdmin, 'PUT', `/habitaciones/${n1.body.id}`, { numero: '999', tipoId: 3 });
    comprobar('no se puede cambiar el número ni el piso (400)', conNumero.status === 400, conNumero.status);
    const cambioTipo = await api(tAdmin, 'PUT', `/habitaciones/${n1.body.id}`, { tipoId: 4 });
    comprobar('sí se puede cambiar el tipo', cambioTipo.status === 200 && cambioTipo.body.tipoId === 4, cambioTipo.body.message);
    const conHistorial = await api(tAdmin, 'DELETE', `/habitaciones/${hab('204')}`);
    comprobar('una habitación con reservas no se elimina (409 CON_HISTORIAL)', conHistorial.status === 409 && conHistorial.body.codigo === 'CON_HISTORIAL', conHistorial.status);
    const libresHoy = (await api(tAna, 'GET', `/habitaciones/disponibles?entrada=${hoy}&salida=${sumarDias(hoy, 1)}`)).body
        .filter((h) => h.estadoFisico === 'disponible' && h.numero !== '303' && !numerosNuevos.includes(h.numero));
    if (libresHoy.length) {
        const h = libresHoy[0];
        registrar(await api(tAna, 'POST', '/reservas', reserva([h.id], hoy, sumarDias(hoy, 1))));
        await api(tAna, 'PATCH', `/habitaciones/${h.id}/estado`, { accion: 'checkin' });
        const conHuesped = await api(tAdmin, 'PUT', `/habitaciones/${h.id}`, { tipoId: h.tipoId === 1 ? 2 : 1 });
        comprobar('no se cambia el tipo con un huésped alojado (409)', conHuesped.status === 409, conHuesped.status);
        await api(tAna, 'PATCH', `/habitaciones/${h.id}/estado`, { accion: 'checkout' });
        await api(tAna, 'PATCH', `/habitaciones/${h.id}/estado`, { accion: 'limpieza-terminada' });
    }
    const borradas = await Promise.all([n1, n2].map((n) => api(tAdmin, 'DELETE', `/habitaciones/${n.body.id}`)));
    comprobar('una habitación sin reservas se elimina', borradas.every((b) => b.status === 200), borradas.map((b) => b.status).join(', '));

    console.log('\n16. Accesos separados de clientes y personal');
    const correoReg = `registro${Date.now()}@correo.com`;
    const conRol = await api(null, 'POST', '/auth/registro', { nombre: 'Cuenta Nueva', correo: correoReg, contrasena: 'Cliente#26', rol: 'admin' });
    comprobar('el registro siempre crea un cliente aunque pida otro rol', conRol.status === 201 && conRol.body.usuario.rol === 'cliente', conRol.body.message);
    const repetido = await api(null, 'POST', '/auth/registro', { nombre: 'Otra', correo: correoReg, contrasena: 'Cliente#26' });
    comprobar('no se registra dos veces el mismo correo (409)', repetido.status === 409, repetido.status);
    const delHotel = await api(null, 'POST', '/auth/registro', { nombre: 'Laura', correo: `laura${sfx}@correo.com`, contrasena: 'Cliente#26' });
    comprobar('no se registra con el correo de un cliente del hotel (409)', delHotel.status === 409, delHotel.status);
    const debil = await api(null, 'POST', '/auth/registro', { nombre: 'Débil', correo: `debil${Date.now()}@correo.com`, contrasena: 'abc' });
    comprobar('el registro exige una contraseña válida (400)', debil.status === 400, debil.status);
    const personalEnClientes = await api(null, 'POST', '/auth/login', { correo: 'ana@hotelsync.com', contrasena: 'Recep123*', acceso: 'cliente' });
    comprobar('el personal no entra por el acceso de clientes (403)', personalEnClientes.status === 403, personalEnClientes.status);
    const clienteEnPersonal = await api(null, 'POST', '/auth/login', { correo: correoReg, contrasena: 'Cliente#26', acceso: 'personal' });
    comprobar('un cliente no entra por el acceso del personal (403)', clienteEnPersonal.status === 403, clienteEnPersonal.status);
    const malaClave = await api(null, 'POST', '/auth/login', { correo: 'ana@hotelsync.com', contrasena: 'mala', acceso: 'cliente' });
    comprobar('con contraseña errónea el mensaje sigue siendo genérico (401)', malaClave.status === 401 && malaClave.body.message === 'Credenciales inválidas', malaClave.body.message);
    const buenAcceso = await api(null, 'POST', '/auth/login', { correo: correoReg, contrasena: 'Cliente#26', acceso: 'cliente' });
    comprobar('el cliente entra por su acceso', buenAcceso.status === 200, buenAcceso.status);
    const adminCliente = await api(tAdmin, 'POST', '/usuarios', { nombre: 'No Permitido', correo: `np${Date.now()}@correo.com`, contrasena: 'Tempo!26', rol: 'cliente' });
    comprobar('el admin no crea cuentas de cliente (400)', adminCliente.status === 400, adminCliente.status);
    const personalConCorreoCliente = await api(tAdmin, 'POST', '/usuarios', { nombre: 'Copia', correo: correoReg, contrasena: 'Tempo!26', rol: 'recepcionista' });
    comprobar('no se crea personal con el correo de un cliente (409)', personalConCorreoCliente.status === 409, personalConCorreoCliente.body.message);
    const idReg = conRol.body.usuario.id;
    const ascender = await api(tAdmin, 'PUT', `/usuarios/${idReg}`, { rol: 'recepcionista' });
    comprobar('un cliente no se convierte en personal (400)', ascender.status === 400, ascender.status);
    const listaPersonal = (await api(tAdmin, 'GET', '/usuarios?tipo=personal')).body;
    const listaClientes = (await api(tAdmin, 'GET', '/usuarios?tipo=clientes')).body;
    comprobar('cada cuenta aparece en una sola lista',
        listaPersonal.every((u) => u.rol !== 'cliente') && listaClientes.every((u) => u.rol === 'cliente')
        && listaClientes.some((u) => u.id === idReg) && !listaPersonal.some((u) => u.id === idReg), `${listaPersonal.length}/${listaClientes.length}`);
    const tReg = conRol.body.token;
    const desactivar = await api(tAdmin, 'PUT', `/usuarios/${idReg}`, { activo: false });
    const yaNo = await api(tReg, 'GET', '/auth/perfil');
    comprobar('el admin desactiva una cuenta de cliente y su sesión deja de servir', desactivar.status === 200 && yaNo.status === 401, yaNo.status);
    const correoRec = `rec${Date.now()}@hotelsync.com`;
    const rec = await api(tAdmin, 'POST', '/usuarios', { nombre: 'Recepción Temporal', correo: correoRec, contrasena: 'Tempo!26', rol: 'recepcionista' });
    const tRec = await login(correoRec, 'Tempo!26');
    await api(tAdmin, 'PUT', `/usuarios/${rec.body.id}`, { contrasena: 'Nueva!2026' });
    const tokenAnterior = await api(tRec, 'GET', '/auth/perfil');
    comprobar('si cambia la contraseña, las sesiones anteriores dejan de servir (401)', tokenAnterior.status === 401, tokenAnterior.status);
    await api(tAdmin, 'DELETE', `/usuarios/${rec.body.id}`);
    await api(tAdmin, 'DELETE', `/usuarios/${idReg}`);

    //cancelar reservas de prueba
    for (const id of creadas) await api(tAdmin, 'PATCH', `/reservas/${id}/cancelar`, { motivo: 'limpieza de pruebas' });
    sockets.forEach((s) => s.disconnect());

    console.log(`\nResultado: ${correctas} correctas, ${fallidas} fallidas`);
    process.exit(fallidas ? 1 : 0);
}

main().catch((err) => {
    console.error('No se pudo ejecutar la prueba:', err.message);
    console.error('¿Está el servidor en marcha (npm start) y cargados schema.sql y seed.sql?');
    process.exit(1);
});
