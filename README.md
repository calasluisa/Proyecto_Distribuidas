# HotelSync v2 - Parcial 2: servicios y seguridad

Sistema distribuido de gestión de habitaciones y reservas hoteleras. En el parcial 1 se construyó el panel en tiempo real con
WebSockets; en esta versión se agrega una **API REST con JWT y roles**, **validaciones**, **transacciones ACID** con bloqueo en la
base de datos, **manejo centralizado de errores**, **logs estructurados** y **auditoría**.

**Stack:** Node.js + Express 5, Socket.io, MySQL (`mysql2`), JWT (`jsonwebtoken`) + `bcryptjs`, Winston + Morgan
(`winston-daily-rotate-file`), React + Vite, y `net` (TCP) para la consola de recepción.

**Protocolos de red:** la consola de recepción usa TCP (puerto 4000); Socket.io usa el servidor HTTP y puede comunicarse mediante
WebSocket (con su fallback de long-polling). UDP escucha solo en `127.0.0.1:4001` y responde a `DISPONIBILIDAD` con conteos
agregados, sin información personal; no acepta comandos ni conexiones remotas.

## Qué cambió respecto al parcial 1

| Parcial 1 | Parcial 2 |
|---|---|
| El recepcionista escribía su nombre | Login con correo y contraseña (bcrypt) y token JWT; el mismo token autentica el WebSocket |
| Cualquiera podía abrir `/admin` y resetear el hotel | Roles `admin`, `recepcionista` y `cliente`, verificados en cada ruta y en el WebSocket |
| Todas las operaciones por Socket.io | Operaciones de negocio por **API REST**; Socket.io queda para avisos en tiempo real y el apartado temporal |
| Control de concurrencia en memoria (colas en un proceso) | `SELECT ... FOR UPDATE` dentro de la transacción: funciona aunque haya varias instancias del servidor |
| Una habitación por reserva | Una reserva puede incluir varias habitaciones (`reserva_habitaciones`), todas o ninguna |
| Tabla `eventos` | Tabla `auditoria` (quién, qué, sobre qué, cuándo, IP, detalle antes/después) guardada en la misma transacción |
| `console.log` | Winston: niveles, JSON por línea, rotación diaria, archivo de errores, id de petición y datos sensibles enmascarados |
| Errores sueltos | Manejador central: todas las respuestas de error con `{ status, error, message, detalles?, path, requestId, timestamp }` |

## Estructura (arquitectura en capas)

```
HotelSync/
├── database/            schema.sql, seed.sql, seed_demo.sql, migraciones/
├── backend/
│   ├── server.js        servidor HTTP + Socket.io + consola TCP
│   ├── app.js           Express: middlewares, rutas /api, frontend compilado, manejador de errores
│   ├── routes/          rutas REST (qué URL y qué rol)
│   ├── controllers/     leen la petición y arman la respuesta HTTP
│   ├── services/        reglas de negocio y transacciones (las usan la API, el WebSocket y la consola TCP)
│   ├── models/          consultas SQL
│   ├── middleware/      auth (JWT y roles), errorHandler, requestId
│   ├── logger/          Winston y Morgan
│   ├── sockets/         eventos de Socket.io (autenticados con JWT)
│   ├── tcp/             consola de recepción por TCP (con login)
│   ├── udp/             consulta local de disponibilidad por UDP
│   ├── utils/           HttpError, validaciones, fechas
│   └── pruebas/         prueba de concurrencia y seguridad
├── frontend/            React + Vite (panel de clientes, recepción y administración)
└── postman/             colección con todas las rutas
```

```
Navegador (React) --REST + JWT--> routes -> controllers -> services -> models -> MySQL
        ^                                                     |
        +---- Socket.io (JWT) <---- realtime.emitir() <-------+----> consola TCP
```

## Ejecutar con Docker (recomendado)

Levanta MySQL y el backend (con el frontend ya compilado) con un solo comando, sin instalar MySQL ni Node.

1. Instalar **Docker Desktop** (en Windows, con WSL2). Conviene que el proyecto no esté dentro de OneDrive.
2. En la raíz del proyecto, copiar `.env.docker.example` como `.env` y cambiar las claves (`MYSQL_ROOT_PASSWORD`,
   `DB_PASSWORD`, `JWT_SECRET`; Google es opcional). Este `.env` de la raíz es solo para Docker y no se sube a Git.
3. Levantar todo:
   ```
   docker compose up -d --build
   ```
   La primera vez MySQL carga `schema.sql` y `seed.sql` (tarda unos segundos). El backend espera a que la base esté lista.
4. Abrir **http://localhost:3000**. Los usuarios de prueba son los de la sección 4.
5. Comprueba que ambos servicios estén `healthy` con `docker compose ps` y que la API responda en
   `http://localhost:3000/api/salud`. Inicia sesión con Ana o el administrador, abre una tarjeta para ver la imagen de
   referencia y prueba una reserva con fechas futuras. Cada tipo de habitación tiene tres imágenes locales en
   `frontend/src/assets/habitaciones/`, nombradas `<tipo>_01.jpg`, `<tipo>_02.jpg` y `<tipo>_03.jpg`; la galería no
   requiere internet ni servicios externos.

| Acción | Comando |
|---|---|
| Ver el estado (`healthy`) | `docker compose ps` |
| Ver los logs del backend | `docker compose logs -f backend` |
| Detener (conserva los datos) | `docker compose down` |
| Reiniciar la base desde cero | `docker compose down -v` y luego `docker compose up -d` |
| Reconstruir tras cambiar código | `docker compose up -d --build` |
| Verificar la API | `Invoke-RestMethod http://localhost:3000/api/salud` (PowerShell) |
| Entrar a MySQL desde Workbench | `127.0.0.1`, puerto **3307**, usuario `hotelsync` y la clave de `.env` |
| Pruebas (desde la carpeta `backend`) | `npm install` una vez, luego `npm run probar` |
| Prueba UDP (dentro del contenedor) | `docker compose exec backend node pruebas/udp.js` |

Notas:
- Puertos publicados: **3000** (web, API y Socket.io) y **4000** (consola TCP). MySQL usa el **3307** del equipo para no
  chocar con un MySQL local, y solo acepta conexiones desde el propio equipo.
- El servicio **UDP** no se publica: por diseño solo acepta consultas locales (127.0.0.1), así que se usa desde dentro del
  contenedor. Publicarlo obligaría a quitar esa protección.
- Los datos de MySQL y la carpeta `backend/logs` se guardan en volúmenes de Docker (`datos_mysql`, `logs_backend`), así que
  sobreviven a `docker compose down`. El panel de logs del administrador los lee igual que antes.
- Contenedores con hora de Ecuador (`TZ=America/Guayaquil`), para que los archivos de log se corten a medianoche local.
- La imagen solo lleva dependencias de producción y corre sin permisos de administrador. Por eso las pruebas se ejecutan
  desde el equipo y no dentro del contenedor.
- Para Google OAuth, la URL de retorno sigue siendo `http://localhost:3000/auth/google/callback`.
- Para probar Google dentro de Docker, completa `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` en el `.env` de la raíz y
  registra esa misma URL de retorno en Google Cloud Console.
- Sin Docker, todo sigue funcionando como antes con las secciones 1 a 3 (`backend/.env` y `npm start`).

## 1. Base de datos (MySQL Workbench)

`File > Open SQL Script` y ejecutar cada script **completo** con *Query > Execute (All or Selection)* o **Ctrl+Shift+Enter**
(Ctrl+Enter ejecuta solo la sentencia del cursor), en una base nueva ejecuta `database/schema.sql`, `database/seed.sql` y,
opcionalmente, `database/seed_demo.sql` (deja habitaciones ocupadas, reservadas y en limpieza; ejecutarlo **una sola vez**).

> `schema.sql` **borra y vuelve a crear** `hotelsync_db`, porque el esquema cambió (reservas con varias habitaciones,
> usuarios, auditoría).
>
> Si ya tienes la base de datos y quieres conservar sus datos, **no vuelvas a ejecutar `schema.sql`**. Si aún no aplicaste
> el rol de cliente, ejecuta primero `database/migraciones/agregar-rol-cliente.sql`; después ejecuta
> `database/migraciones/forzar-contrasena-clientes.sql` para añadir el estado de contraseña y exigir que los clientes
> existentes la configuren al volver a iniciar sesión.

## 2. Backend

```bash
cd backend
npm install
npm start            # HTTP y WebSocket :3000, TCP :4000, UDP local :4001
```

La configuración está en `backend/.env` (modelo en `.env.example`): datos de MySQL, `JWT_SECRET`, `JWT_EXPIRA` (8h),
credenciales de Google OAuth 2.0, `LOG_LEVEL` y `DEMORA_TX_MS` (solo para la demo, ver abajo). `.env` está en `.gitignore`:
no se sube a GitHub.

Para Google, configura `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`. En Google Cloud Console agrega
`http://localhost:3000/auth/google/callback` como URI de redirección autorizada. En desarrollo usa
`FRONTEND_URL=http://localhost:5173`; para servir el frontend compilado desde el backend, usa
`FRONTEND_URL=http://localhost:3000`.

## 3. Frontend

- **Desarrollo** (backend en marcha): `cd frontend && npm install && npm run dev` y abrir `http://localhost:5173`.
- **Una sola dirección**: `npm run build` dentro de `frontend/` y abrir `http://localhost:3000`.

## 4. Usuarios de prueba

| Correo | Contraseña | Rol |
|---|---|---|
| admin@hotelsync.com | Admin123* | admin |
| ana@hotelsync.com | Recep123* | recepcionista |
| carla@hotelsync.com | Recep123* | recepcionista |

No hay registro público por formulario: el administrador gestiona las cuentas con rol administrador, recepcionista o cliente en
Administración > Usuarios.
También se puede iniciar sesión con Google desde el acceso de clientes o de personal. Si el correo de Google está verificado
y coincide con una cuenta activa, entra a esa misma cuenta y conserva su rol y contraseña local. Un correo sin cuenta solo
puede crear una cuenta de cliente desde el acceso de clientes. Las cuentas nuevas creadas con Google deben configurar una
contraseña local antes de usar el login normal; el sistema no asigna contraseñas derivadas del correo. El administrador puede
editar, desactivar o eliminar cuentas.
Para generar un hash a mano: `cd backend && npm run hash -- "MiClave"`.

## Flujo de pantallas

1. **Inicio (público):** muestra cuántas habitaciones hay disponibles hoy, en total y por tipo, sin datos de clientes. Se
   actualiza en tiempo real por el canal público de Socket.io `/publico`, que no pide token.
2. **Iniciar sesión:** correo y contraseña, o continuar con Google. Los clientes Google sin contraseña local deben configurarla
   obligatoriamente antes de entrar al panel; luego pueden iniciar sesión con el mismo correo y la contraseña que eligieron.
3. **Menú según el rol:** el administrador entra a *Administración* (y puede pasar a *Recepción*); recepción entra al panel
   operativo; el cliente puede consultar habitaciones, crear reservas y gestionar únicamente las suyas.

## 5. API REST

Todas las rutas (menos las rutas públicas de salud, autenticación e inicio OAuth) piden `Authorization: Bearer <token>`.

| Método y ruta | Rol | Qué hace |
|---|---|---|
| `GET /api/salud` | público | estado del servicio y de la base |
| `GET /api/publico/disponibilidad` | público | conteo de disponibles hoy, total y por tipo |
| `POST /api/auth/login` | público | `{ correo, contrasena }` -> `{ token, usuario }` |
| `GET /api/auth/google?acceso=cliente\|personal` | público | inicia OAuth 2.0 para el tipo de acceso elegido |
| `GET /auth/google/callback` | público | valida el correo de Google y autentica la cuenta existente correspondiente; solo crea clientes nuevos desde el acceso de clientes |
| `POST /api/auth/google/intercambiar` | público | intercambia un ticket de un solo uso por `{ token, usuario }` |
| `GET /api/auth/perfil` | autenticado | datos del usuario del token |
| `PUT /api/auth/contrasena` | autenticado | establece o cambia contraseña propia; requiere Google reciente o contraseña actual |
| `GET /api/habitaciones?piso=&tipoId=&estado=` | autenticado | habitaciones con su estado de hoy; sin datos de otros huéspedes |
| `GET /api/habitaciones/disponibles?entrada=&salida=` | autenticado | libres en un rango de fechas |
| `GET /api/habitaciones/catalogos` | autenticado | pisos y tipos |
| `GET /api/habitaciones/:id` | autenticado | detalle sin datos privados de huéspedes |
| `PATCH /api/habitaciones/:id/estado` | admin, recepcionista | `{ accion }`: checkin, checkout, limpieza-terminada, mantenimiento-on, mantenimiento-off |
| `GET /api/habitaciones/gestion` | admin | pisos (con el siguiente número libre), tipos y habitaciones con su número de reservas |
| `POST /api/habitaciones` | admin | `{ pisoId, tipoId }`; el número lo genera el sistema |
| `PUT /api/habitaciones/:id` | admin | `{ tipoId }`; solo cambia el tipo, no con un huésped alojado |
| `DELETE /api/habitaciones/:id` | admin | solo si nunca tuvo reservas; si tiene, 409 `CON_HISTORIAL` |
| `POST /api/habitaciones/pisos` | admin | agrega el siguiente piso |
| `GET /api/reservas?estado=&desde=&hasta=&clienteId=&habitacionId=` | cliente (propias), admin, recepcionista | listado con filtros |
| `GET /api/reservas/:id` | cliente (propia), admin, recepcionista | detalle con habitaciones, precios y total (factura) |
| `POST /api/reservas` | autenticado | crea una reserva; para clientes, el servidor usa el correo de su cuenta |
| `PATCH /api/reservas/:id/cancelar` | cliente (propia), admin, recepcionista | `{ motivo? }` |
| `GET /api/clientes?q=`, `GET /api/clientes/:id` | admin, recepcionista | búsqueda y detalle de clientes |
| `GET /api/clientes/para-reserva?q=` | admin, recepcionista | busca fichas de clientes y cuentas en línea aún sin historial para asociarlas a una reserva |
| `POST /api/clientes`, `PUT /api/clientes/:id` | admin, recepcionista | alta y edición (la cédula no se cambia) |
| `DELETE /api/clientes/:id` | admin | elimina ficha y cuenta en línea si no tiene reservas; conserva el historial |
| `GET/POST /api/usuarios`, `GET/PUT /api/usuarios/:id` | admin | listar, crear, editar, activar o desactivar (`{ activo }`) |
| `DELETE /api/usuarios/:id` | admin | elimina cuentas de recepción o clientes; las cuentas admin no se pueden eliminar |
| `GET /api/admin/estadisticas` | admin | contadores, ocupación e ingresos |
| `GET /api/admin/auditoria?entidad=&entidadId=&accion=&usuarioId=&desde=&hasta=` | admin | registro de auditoría |
| `GET /api/admin/auditoria/acciones` | admin | acciones registradas (para el filtro) |
| `GET /api/admin/logs/resumen?dia=` | admin | conteo por nivel y módulo del día, y los días con archivo |
| `GET /api/admin/logs?dia=&nivel=&modulo=&buscar=&limite=` | admin | entradas del día; `nivel` es exacto (no mínimo) |
| `POST /api/admin/liberar-bloqueos`, `POST /api/admin/reset` | admin | acciones de administración |

**Códigos:** 200/201 éxito, 400 datos inválidos, 401 sin token o token inválido/vencido, 403 rol sin permiso, 404 no existe,
409 conflicto de negocio (habitación ocupada, reserva ya cancelada, correo repetido), 500 error interno (sin detalles al cliente).

## 6. Seguridad

- **Contraseñas** con bcrypt (costo 10); nunca se devuelven ni se escriben en logs. Las nuevas contraseñas locales requieren
  exactamente 8 caracteres, con mayúscula, minúscula, número y símbolo. Configurarlas desde una sesión Google verificada
  evita depender de una clave inicial predecible.
- **JWT** firmado con `JWT_SECRET`, con id, nombre y rol; expira en 8 h (un turno).
- En cada petición se comprueba que la cuenta **siga activa**: si el admin la desactiva, su token deja de servir al instante
  y sus conexiones en tiempo real se cierran.
- **Roles** con el middleware `permitirRoles(...)`. El frontend oculta controles operativos a clientes, pero la protección real
  está en el servidor; reservas y eventos se filtran por el correo autenticado.
- **WebSocket autenticado**: el cliente envía el JWT en el handshake (`io({ auth: { token } })`); sin token válido se rechaza.
- **Login** con mensaje genérico ("Credenciales inválidas") para no revelar si el correo existe; los intentos fallidos quedan en
  la auditoría y en el log con nivel `warn`.
- La consola TCP exige `/login <correo> <contraseña>` antes de cualquier comando y solo permite cuentas de administración o recepción.
- Las cuentas nuevas creadas con Google tienen rol de cliente y se autentican mediante Google; no usan una contraseña predecible.
- El cliente solo recibe y puede modificar sus propias reservas. El servidor filtra sus datos tanto en REST como en Socket.io.

## 7. Transacciones ACID y concurrencia

`config/db.js` tiene `transaccion(fn, { aislamiento })`: abre una conexión, `BEGIN`, ejecuta `fn`, `COMMIT` si todo sale bien y
`ROLLBACK` si algo falla. Si MySQL detecta un interbloqueo, la transacción se reintenta hasta 3 veces.

Crear una reserva (`services/reservaService.js`) es una sola transacción con nivel **READ COMMITTED**:

1. `SELECT ... FROM habitaciones WHERE id IN (...) ORDER BY id FOR UPDATE`: bloquea las filas de las habitaciones. Si otra
   reserva de la misma habitación llega al mismo tiempo (desde otro navegador o desde **otra instancia** del servidor), espera aquí
   hasta que la primera termine. El orden por id evita interbloqueos.
2. Verifica que ninguna esté en mantenimiento y que no haya choque de fechas (`entrada_A < salida_B` y `salida_A > entrada_B`).
   Con READ COMMITTED, después de esperar el bloqueo, esta consulta ya ve la reserva que la otra transacción confirmó.
3. Guarda el cliente, la reserva, una fila por habitación (con su precio y subtotal) y el **registro de auditoría**.
4. `COMMIT`. Recién entonces se avisa a todos por Socket.io.

Así se cumplen las propiedades: **atomicidad** (una reserva de 2 habitaciones donde una está ocupada no deja nada guardado),
**consistencia** (reglas de negocio más `CHECK`, `UNIQUE` y llaves foráneas en la base), **aislamiento** (el bloqueo de fila
serializa las reservas de la misma habitación) y **durabilidad** (InnoDB confirma en disco al hacer `COMMIT`).

Check-in y check-out también son transaccionales: cambian todas las habitaciones de la reserva y el estado de la reserva juntos.
El "apartado" de 60 s mientras se llena el formulario sigue existiendo, pero ahora es solo una ayuda visual: la garantía de que
no haya doble reserva la da la base de datos.

**Ver la espera en vivo:** pon `DEMORA_TX_MS=5000` en `.env`, reinicia, abre la petición *Crear reserva* de Postman en dos
pestañas y pulsa *Send* en ambas en menos de 5 s: la primera responde 201 y la segunda queda esperando el bloqueo y luego recibe
409. (Desde el navegador no se ve, porque el apartado de 60 s ya impide que otro usuario abra el formulario.) Vuelve a dejarlo
en 0 al terminar.

## 8. Manejo de errores

- `utils/HttpError.js`: errores controlados con código HTTP (`HttpError.badRequest`, `.notFound`, `.conflict`...).
- `utils/validar.js`: acumula los errores de un formulario y responde 400 con `detalles: [{ campo, mensaje }]`.
- `middleware/errorHandler.js`: manejador central. Clasifica errores de validación (400), de negocio (409), de autenticación
  (401/403), JSON mal formado (400), errores de MySQL (`ER_DUP_ENTRY` -> 409) y del sistema (500). Los 4xx se registran con nivel
  `warn`; los 5xx con nivel `error` y la traza, que **nunca** se envía al cliente.

```json
{
  "status": 409,
  "error": "Conflict",
  "message": "La habitación 302 ya está reservada del 2027-03-10 al 2027-03-12",
  "path": "/api/reservas",
  "requestId": "2d879074-70ff-48ff-958e-77fec614994f",
  "timestamp": "2026-12-09T15:23:23.136Z"
}
```

## 9. Logs y auditoría

- **Winston** (`logger/index.js`), niveles `error`, `warn`, `info`, `http`, `debug`:
  - consola legible con colores;
  - `backend/logs/application-AAAA-MM-DD.log`: **JSON por línea** (marca de tiempo, nivel, módulo, mensaje y metadatos);
  - `backend/logs/errors-AAAA-MM-DD.log`: solo errores;
  - un archivo nuevo por día, sin comprimir (se abren directo en VS Code); se guardan 14 días (30 los de errores);
  - `logs/.rotacion/` guarda archivos de control de Winston y el marcador del servidor: no hace falta abrirlos.
- **Morgan** registra cada petición HTTP (método, URL, estado, ms, usuario, IP) con nivel `http`.
- Cada petición recibe un **requestId** (cabecera `X-Request-Id`) que aparece en todos sus logs y en la respuesta de error:
  sirve para rastrear una petición de punta a punta (y entre servicios en el parcial 3).
- **Datos sensibles:** contraseñas, hashes y tokens nunca se escriben; cédulas y correos de clientes se enmascaran (`17******78`).
- **Arranque, apagado y caídas del servidor** (módulo `servidor`):
  - al iniciar se registra la versión, el puerto, el pid y la base de datos;
  - con Ctrl+C, `kill` o al cerrar la terminal se registra "Servidor detenido (motivo), estuvo activo X min", se cierran
    los sockets, el servidor TCP y las conexiones a MySQL, y se espera a que el log termine de escribirse;
  - un error no controlado se registra en `errors-*.log` con su traza antes de salir;
  - un cierre forzado (Administrador de tareas, `kill -9`, apagón) no se puede registrar en el momento porque el proceso muere
    sin aviso. Para eso el servidor actualiza un marcador cada 10 s; al volver a arrancar, si el marcador quedó "activo",
    se registra el error "El servidor anterior terminó de forma inesperada" con la hora de su última señal.
  - Nota: un 500 es la respuesta a una petición que falló con el servidor encendido; con el servidor apagado nadie responde
    y el panel muestra "Reconectando…".
- **Auditoría** (tabla `auditoria`): reservas creadas o canceladas, cambios de estado, altas y cambios de usuarios y clientes,
  logins, intentos fallidos, liberación de bloqueos y reseteos, con usuario, IP y detalle en JSON. Se guarda **en la misma
  transacción** que la operación. Se consulta en *Administración > Auditoría* (con filtro por entidad, acción y fechas) o en `GET /api/admin/auditoria`.

## 10. Pruebas

- **Concurrencia y seguridad:** con el backend en marcha, `cd backend && npm run probar`. Comprueba 401/403, formato de
  errores, **6 reservas simultáneas de la misma habitación (solo 1 se acepta)**, atomicidad con varias habitaciones, reglas de
  fechas, apartado temporal, tiempo real, WebSocket sin token, cancelación, auditoría, permisos de logs, la pantalla pública
  (sin datos privados y actualizada en vivo) y el borrado de usuarios. Al final cancela las
  reservas de prueba.
- **Privacidad de clientes:** `cd backend && npm run probar:privacidad`. Comprueba que los clientes solo reciban sus reservas,
  que no vean actividad interna ni detalles de otros huéspedes y que el listado se filtre por correo.
- **Contraseña local:** `cd backend && npm run probar:cuenta`. Verifica establecimiento desde Google, rechazo de claves débiles
  y exigencia de la contraseña actual en cambios desde una sesión local.
- **Google y roles:** `cd backend && npm run probar:google`. Comprueba correos verificados, acceso correcto de admin,
  recepcionistas y clientes, rechazo al elegir el acceso equivocado y conservación de las contraseñas locales existentes.
- **Selector de clientes para reservas:** `cd backend && npm run probar:selector-reserva`. Comprueba la mezcla de fichas e
  historiales con cuentas sin ficha y que la asociación respete nombre y rol de la cuenta.
- **UDP:** `cd backend && npm run probar:udp`. Comprueba que el servicio responda en loopback con conteos agregados y rechace
  mensajes distintos de `DISPONIBILIDAD`.
- **Postman:** importa `postman/HotelSync_v2.postman_collection.json`. La carpeta de autenticación prueba Ana, Carla, admin y
  un cliente que crea con correo único; guarda automáticamente sus tokens. Algunas peticiones de creación con datos fijos pueden
  devolver 409 al repetirlas porque el registro ya existe.

## 11. Guion de demostración

1. **Login y roles.** Abre dos ventanas: Ana (recepcionista) y el administrador. Ana no ve la pestaña *Administración*; en
   Postman, `GET /api/usuarios` con el token de Ana devuelve 403.
2. **Tiempo real.** Ana abre la 301 y pulsa *Reservar esta habitación*: en la otra ventana la llave aparece rayada con
   "Reservando: Ana". Ana llena los datos (si la cédula ya existe, se completan solos), revisa la factura y confirma: aparece el
   recibo y la reserva llega a todos los paneles y a la actividad en vivo.
3. **Doble reserva.** Con `DEMORA_TX_MS=5000`, lanza la misma reserva desde Postman dos veces casi a la vez: la segunda espera y
   recibe 409. O ejecuta `npm run probar` y muestra el bloque 3.
4. **Transacción y auditoría.** En Postman, reserva `[204, 201]` en fechas donde la 201 ya está ocupada: 409 y la 204 sigue libre
   (rollback). En *Administración > Auditoría* se ve la reserva confirmada con su detalle; la fallida no dejó rastro.
5. **Errores y logs.** Envía una reserva con datos inválidos (400 con detalle por campo), sin token (401) y a una ruta que no
   existe (404). En *Administración > Logs* aparecen como `warn` con su requestId; abre `backend/logs/` para ver el JSON.
6. **Seguridad.** El admin desactiva o elimina a Carla: su panel vuelve al login y su token deja de funcionar.
7. **Pantalla pública.** Abre `http://localhost:3000` en otra ventana sin iniciar sesión: al reservar o enviar una habitación a
   mantenimiento, el número de disponibles cambia solo.
8. **Caída del servidor.** Detén el backend con Ctrl+C y muestra la línea "Servidor detenido" en `backend/logs/`.
9. **Consola TCP.** `telnet localhost 4000`, `/login ana@hotelsync.com Recep123*`, `/resumen`, `/habitaciones 1`. Los cambios del
   navegador llegan como `[aviso]`.

## 12. Eventos de Socket.io

| Cliente -> servidor | Servidor -> clientes |
|---|---|
| handshake con `auth: { token }` | `init` (estado adecuado al rol; los clientes solo reciben sus reservas) |
| `bloquear-habitacion`, `desbloquear-habitacion` | `habitacion-bloqueada`, `habitacion-desbloqueada` |
| `pedir-estado` | `reserva-creada`, `reserva-cancelada`, `estado-cambiado` (datos filtrados para clientes) |
| | `evento-nuevo` (solo administración/recepción), `estado-reiniciado`, `catalogo-cambiado` |
| canal `/publico` (sin token) | `disponibilidad` (solo conteos) |

## 13. Lo que queda para el parcial 3

- Separar `habitaciones`, `reservas` y `notificaciones` en servicios; la capa `services/` ya está aislada para eso.
- RabbitMQ: `realtime.emitir()` es el punto donde se publicarían los eventos en una cola.
- Docker ya está listo para una instancia (ver "Ejecutar con Docker"). Falta varias instancias y NGINX: `/api/salud` sirve para el chequeo del balanceador, `trust proxy` ya está configurado y
  el control de concurrencia ya está en la base de datos. El apartado temporal de 60 s y Socket.io necesitarán un almacén
  compartido (por ejemplo, Redis y su adaptador para Socket.io).

## Reglas de negocio de clientes

- La cédula identifica al cliente: 10 dígitos, sin dígito verificador, para poder usar números de ejemplo.
- **Reservas desde recepción:** se puede registrar un cliente nuevo o buscar por cédula, nombre o correo una ficha existente
  o una cuenta de cliente aún sin ficha. Al elegir una cuenta sin historial, recepción ingresa la cédula para crear la ficha;
  el servidor verifica que el correo y el nombre correspondan a una cuenta de cliente antes de vincularla.
- **Desde una reserva nunca se modifican los datos de un cliente.** Si la cédula ya existe, el formulario muestra la tarjeta
  "Cliente registrado" con sus datos bloqueados; "Cambiar cliente" permite elegir otra ficha o registrar a otra persona. Si
  se envían datos distintos por la API, el servidor responde 409 `CLIENTE_EXISTENTE` y no guarda nada.
- Un correo solo puede pertenecer a un cliente.
- **Pantalla Clientes** (recepcionista y admin): búsqueda, historial y edición. El correo y el teléfono se editan normalmente.
  Cambiar la **cédula o el nombre** exige un motivo y, si lo hace un recepcionista, se notifica al admin.
- **Cambios sensibles** (Administración): lista de cambios de cédula o nombre hechos por recepción, con antes, después,
  motivo, quién y cuándo. El admin los marca como revisados. Se guarda en la tabla `auditoria` (acciones `editar_sensible`
  y `revisar_cambio`), sin tablas nuevas.
- **Cliente con cuenta de Google:** su primera reserva crea su perfil (cédula y nombre), unido a su cuenta por el correo. Desde
  entonces la cédula y el nombre quedan fijos y solo puede cambiar su teléfono en "Mi perfil" (`GET/PUT /api/perfil`).
  El correo de un cliente con cuenta en línea (Google o correo) no se puede cambiar desde recepción; la sección Clientes indica el origen de la cuenta.
- Una reserva confirmada no se edita: solo se cancela si está activa.

## Reglas de negocio de habitaciones

- El admin las gestiona en **Administración > Habitaciones**. Elige el piso y el tipo; el número se genera solo:
  número de piso + el siguiente número libre (`101`, `102`...). Si se eliminó una, su número se vuelve a usar.
- Dos altas a la vez en el mismo piso no chocan: la transacción bloquea la fila del piso (`FOR UPDATE`).
- **Agregar piso** crea el siguiente (`4`, "Cuarto piso").
- **Editar:** solo el tipo. El número y el piso no cambian, y no se puede cambiar con un huésped alojado. Las reservas ya
  hechas conservan el precio con el que se reservaron.
- **Eliminar:** solo si la habitación nunca tuvo reservas y nadie la está reservando en ese momento. Si tiene historial,
  se ofrece **Enviar a mantenimiento**, para no perder las facturas ni la auditoría.
- Todo queda en la auditoría y los paneles se actualizan en tiempo real.

## Accesos y cuentas

- La pantalla de inicio tiene dos entradas:
  - **Clientes** ("Iniciar sesión" o "Reserva tu habitación"): entran con correo y contraseña o con Google. Desde ahí
    pueden **crear su cuenta** (`POST /api/auth/registro`), que siempre queda con rol `cliente`.
  - **Personal del hotel**: entra con correo y contraseña o con Google usando el acceso de personal; las cuentas las crea
    el administrador y Google no crea cuentas de personal automáticamente.
- `POST /api/auth/login` acepta `acceso: "cliente" | "personal"`. El acceso de Google también conserva esa selección durante
  el callback OAuth. Si la cuenta no corresponde al acceso elegido, responde con error sin cambiar el rol.
- Google solo autentica un usuario existente cuando el proveedor confirma el correo y coincide con el de la cuenta activa.
  El usuario conserva su rol y contraseña local. Un correo sin cuenta solo puede crear un cliente desde el acceso de clientes.
- Las cuentas nuevas creadas con Google no tienen contraseña local hasta que su titular configure una; las cuentas existentes
  conservan su contraseña, por lo que Google no la cambia ni cierra otras sesiones.
- El registro no acepta un correo que ya pertenece a un cliente del hotel, para no vincular datos ajenos; esa persona
  puede entrar con Google con ese correo.
- **Administración > Usuarios** se divide en **Personal** (crear, editar, desactivar, eliminar; roles admin o
  recepcionista) y **Cuentas de clientes** (cómo se registró, su cédula si ya reservó, activar, desactivar, eliminar).
  Un cliente no se convierte en personal ni al revés. `GET /api/usuarios?tipo=personal|clientes`.
- Si cambia la contraseña de una cuenta, las sesiones abiertas con la contraseña anterior dejan de servir.

## Logs en el panel

- **Administración > Logs** tiene un selector de **día** (los archivos se guardan 14 días).
- Filtros de **nivel exacto** (elegir "Advertencia" muestra solo advertencias, no errores) y de **módulo**, además de la
  búsqueda por texto. También se filtra haciendo clic en los conteos del resumen.
- Las filas tienen color según el nivel; al hacer clic en una se ve el detalle completo (requestId, usuario, URL, estado,
  duración y, en los errores, la pila).
