# Probar HotelSync con Postman

Esta carpeta contiene la coleccion de peticiones lista para importar. No necesitas crear las peticiones a mano ni importar un environment separado.

## 1. Preparar el proyecto

1. Inicia MySQL. En MySQL Workbench ejecuta `database/schema.sql` y despues `database/seed.sql`. **`schema.sql` elimina y vuelve a crear `hotelsync_db`**; no lo ejecutes si necesitas conservar datos. `database/seed_demo.sql` es opcional y puede cambiar el estado inicial de habitaciones.
2. Comprueba que `backend/.env` existe y contiene la configuracion de MySQL y un `JWT_SECRET`.
3. En PowerShell, inicia el backend y dejalo abierto:

   ```powershell
   cd D:\HotelSync_v2\Proyecto_Distribuidas\backend
   npm.cmd install
   npm.cmd start
   ```

   Debe iniciar en `http://localhost:3000`. Si aparece un error de configuracion o conexion a MySQL, resuelvelo antes de enviar peticiones.

## 2. Importar la coleccion

1. Abre Postman y selecciona **Import**.
2. Selecciona **Files** y elige `postman/HotelSync_v2.postman_collection.json`.
3. Abre la coleccion **HotelSync v2 - API REST**. No hace falta seleccionar ningun environment: la coleccion ya incluye sus variables.
4. Si el backend usa otra direccion, abre **... > Edit > Variables** y cambia `baseUrl`. El valor por defecto es `http://localhost:3000/api`.

## 3. Ejecutar las peticiones

Usa **Send** en cada peticion y sigue el orden numerado de carpetas:

1. **0. Publico:** envia `Estado del servicio`; espera `200`. Si falla, revisa que el backend este activo.
2. **1. Autenticacion:** envia `Login recepcionista (Ana)`, `Login recepcionista (Carla)` y `Login administrador`. Luego envia `Registrar cliente de prueba` y `Login cliente de prueba`. Las pruebas guardan sus JWT en `token` (Ana), `tokenCarla`, `tokenAdmin` y `tokenCliente`; tambien puedes consultar el perfil de cada uno. `Login con contraseña incorrecta (401)` es intencional y debe devolver `401`.
3. **2. Habitaciones:** las peticiones protegidas usan automaticamente el token de Ana. Las peticiones que dicen `(admin)` usan el token del administrador. Las peticiones de rol no autorizado deben devolver `403`.
4. **3. Reservas:** usa fechas futuras sin reservas para `fechaEntrada` y `fechaSalida` (estan en **Edit > Variables**). La habitacion `9` corresponde a la 301; las habitaciones `10` y `11` corresponden a la 302 y 303. Envia `Crear reserva (una habitación)` antes de `Misma habitación y fechas otra vez (409)`: el `409` es lo esperado. La primera peticion guarda `reservaId`, que se usa en detalle y cancelacion. Para que la reserva de varias habitaciones funcione, ambas habitaciones tambien deben estar libres en esas fechas.
5. **4. Clientes:** busca o crea clientes. Repetir una creacion puede devolver `409` si la cedula ya existe.
6. **5. Usuarios (admin):** compara permisos: Ana y Carla (recepcionistas) y el cliente deben recibir `403` al listar usuarios; el admin puede hacerlo. Envia `Crear usuario` antes de editarlo, desactivarlo, activarlo o eliminarlo. La variable `usuarioId` se guarda al crear el usuario. La eliminacion es definitiva; solo elimina el usuario de prueba creado por esta coleccion.
7. **6. Administracion:** consulta estadisticas, auditoria y logs. **No envies `Resetear hotel (cuidado)` salvo que quieras cancelar todas las reservas vigentes y liberar las habitaciones.**
8. **7. Manejo de errores:** estas peticiones son intencionalmente invalidas y deben devolver los codigos indicados en sus nombres: `401`, `404` o `400`.

Tambien puedes abrir **Runner** para ejecutar una seleccion de peticiones en orden. No ejecutes toda la coleccion indiscriminadamente: contiene peticiones que crean, modifican y eliminan datos, y la peticion de reset cancela reservas vigentes.

La autenticacion con Google requiere consentimiento interactivo en el navegador; no se puede completar como una peticion automatizada del Runner. Desde la app, usa **acceso de clientes** para un cliente y **acceso del personal** para Ana, Carla o el admin. Google debe devolver un correo verificado que coincida con la cuenta; los usuarios nuevos solo se crean como clientes.

## 4. Si algo falla

- **No conecta / `ECONNREFUSED`:** inicia el backend y confirma que `baseUrl` apunte al puerto correcto.
- **`401` en una peticion protegida:** vuelve a enviar el login correspondiente para renovar el token.
- **`409` en una peticion de creacion:** puede significar que el dato ya existe o que la habitacion ya esta reservada. Usa datos nuevos o fechas disponibles.
- **Falta `JWT_SECRET`:** verifica que la variable este en `backend/.env`, no solo en `.env.example`, y reinicia el backend.

Las cuentas de prueba cargadas por `database/seed.sql` son `ana@hotelsync.com` / `Recep123*` y `carla@hotelsync.com` / `Recep123*` (recepcionistas), y `admin@hotelsync.com` / `Admin123*` (administrador). `Registrar cliente de prueba` crea un cliente con correo unico en cada ejecucion.
