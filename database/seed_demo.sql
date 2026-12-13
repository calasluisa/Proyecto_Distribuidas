-- HotelSync v2: datos de demo
-- ejecutar despues de seed
SET NAMES utf8mb4;
USE hotelsync_db;

INSERT INTO clientes (cedula, nombre, correo, telefono) VALUES
  ('0100000017', 'María Torres',  'maria.torres@correo.com',  '0991111111'),
  ('1700000027', 'Carlos Vega',   'carlos.vega@correo.com',   '0992222222'),
  ('0500000039', 'Lucía Andrade', 'lucia.andrade@correo.com', '0993333333'),
  ('1800000042', 'Pedro Salinas', 'pedro.salinas@correo.com', '0994444444')
ON DUPLICATE KEY UPDATE nombre = VALUES(nombre);

-- 102 y 203 ocupadas
INSERT INTO reservas (cliente_id, fecha_entrada, fecha_salida, estado, total, usuario_id, creado_por)
  SELECT id, DATE_SUB(CURDATE(), INTERVAL 1 DAY), DATE_ADD(CURDATE(), INTERVAL 2 DAY), 'en_curso', 150.00, 2, 'Ana Torres'
  FROM clientes WHERE cedula = '0100000017';
INSERT INTO reserva_habitaciones (reserva_id, habitacion_id, precio_noche, subtotal)
  VALUES (LAST_INSERT_ID(), 2, 50.00, 150.00);

INSERT INTO reservas (cliente_id, fecha_entrada, fecha_salida, estado, total, usuario_id, creado_por)
  SELECT id, DATE_SUB(CURDATE(), INTERVAL 2 DAY), DATE_ADD(CURDATE(), INTERVAL 1 DAY), 'en_curso', 180.00, 3, 'Carla Vega'
  FROM clientes WHERE cedula = '1700000027';
INSERT INTO reserva_habitaciones (reserva_id, habitacion_id, precio_noche, subtotal)
  VALUES (LAST_INSERT_ID(), 7, 60.00, 180.00);

-- 103 y 202 reservadas hoy
INSERT INTO reservas (cliente_id, fecha_entrada, fecha_salida, estado, total, usuario_id, creado_por)
  SELECT id, CURDATE(), DATE_ADD(CURDATE(), INTERVAL 2 DAY), 'activa', 120.00, 2, 'Ana Torres'
  FROM clientes WHERE cedula = '0500000039';
INSERT INTO reserva_habitaciones (reserva_id, habitacion_id, precio_noche, subtotal)
  VALUES (LAST_INSERT_ID(), 3, 60.00, 120.00);

INSERT INTO reservas (cliente_id, fecha_entrada, fecha_salida, estado, total, usuario_id, creado_por)
  SELECT id, CURDATE(), DATE_ADD(CURDATE(), INTERVAL 3 DAY), 'activa', 150.00, 3, 'Carla Vega'
  FROM clientes WHERE cedula = '1800000042';
INSERT INTO reserva_habitaciones (reserva_id, habitacion_id, precio_noche, subtotal)
  VALUES (LAST_INSERT_ID(), 6, 50.00, 150.00);

-- estados fisicos
UPDATE habitaciones SET estado = 'ocupada'  WHERE numero IN ('102', '203');
UPDATE habitaciones SET estado = 'limpieza' WHERE numero IN ('104', '304');
