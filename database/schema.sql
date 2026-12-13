-- HotelSync v2: esquema
-- Borra y recrea la base

DROP DATABASE IF EXISTS hotelsync_db;
CREATE DATABASE hotelsync_db
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE hotelsync_db;

CREATE TABLE pisos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  numero INT NOT NULL UNIQUE,
  descripcion VARCHAR(100) NOT NULL
);

CREATE TABLE tipos_habitacion (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(30) NOT NULL UNIQUE,
  capacidad INT NOT NULL CHECK (capacidad > 0),
  precio_base DECIMAL(10,2) NOT NULL CHECK (precio_base > 0),
  servicios VARCHAR(255) NOT NULL DEFAULT ''
);

-- reservada se calcula aparte
CREATE TABLE habitaciones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  numero VARCHAR(10) NOT NULL UNIQUE,
  piso_id INT NOT NULL,
  tipo_id INT NOT NULL,
  estado ENUM('disponible','ocupada','limpieza','mantenimiento') NOT NULL DEFAULT 'disponible',
  FOREIGN KEY (piso_id) REFERENCES pisos(id),
  FOREIGN KEY (tipo_id) REFERENCES tipos_habitacion(id)
);

CREATE TABLE clientes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cedula VARCHAR(10) NOT NULL UNIQUE,
  nombre VARCHAR(100) NOT NULL,
  correo VARCHAR(100) NOT NULL,
  telefono VARCHAR(15) NOT NULL DEFAULT '',
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- empleados con acceso
CREATE TABLE usuarios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL,
  correo VARCHAR(100) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  contrasena_configurada TINYINT(1) NOT NULL DEFAULT 1,
  rol ENUM('admin','recepcionista','cliente') NOT NULL DEFAULT 'recepcionista',
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE reservas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cliente_id INT NOT NULL,
  fecha_entrada DATE NOT NULL,
  fecha_salida DATE NOT NULL,
  estado ENUM('activa','en_curso','finalizada','cancelada') NOT NULL DEFAULT 'activa',
  total DECIMAL(10,2) NOT NULL DEFAULT 0,
  usuario_id INT NULL,
  creado_por VARCHAR(100) NOT NULL DEFAULT '',
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (fecha_salida > fecha_entrada),
  FOREIGN KEY (cliente_id) REFERENCES clientes(id),
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL,
  INDEX idx_reservas_fechas (fecha_entrada, fecha_salida),
  INDEX idx_reservas_estado (estado)
);

-- habitaciones de cada reserva
CREATE TABLE reserva_habitaciones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  reserva_id INT NOT NULL,
  habitacion_id INT NOT NULL,
  precio_noche DECIMAL(10,2) NOT NULL,
  subtotal DECIMAL(10,2) NOT NULL,
  UNIQUE KEY uq_reserva_habitacion (reserva_id, habitacion_id),
  FOREIGN KEY (reserva_id) REFERENCES reservas(id),
  FOREIGN KEY (habitacion_id) REFERENCES habitaciones(id),
  INDEX idx_rh_habitacion (habitacion_id)
);

-- registro de auditoria
CREATE TABLE auditoria (
  id INT AUTO_INCREMENT PRIMARY KEY,
  accion VARCHAR(40) NOT NULL,
  entidad VARCHAR(30) NOT NULL,
  entidad_id INT NULL,
  descripcion VARCHAR(255) NOT NULL,
  detalle TEXT NULL,
  usuario_id INT NULL,
  usuario VARCHAR(100) NOT NULL DEFAULT '',
  ip VARCHAR(45) NOT NULL DEFAULT '',
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_auditoria_entidad (entidad, entidad_id),
  INDEX idx_auditoria_fecha (creado_en)
);
