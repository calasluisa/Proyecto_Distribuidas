USE hotelsync_db;

-- Ejecutar una sola vez, después de agregar-rol-cliente.sql si la base aún no tiene ese rol.
ALTER TABLE usuarios
  ADD COLUMN contrasena_configurada TINYINT(1) NOT NULL DEFAULT 1;

UPDATE usuarios
SET contrasena_configurada = 0
WHERE rol = 'cliente';
