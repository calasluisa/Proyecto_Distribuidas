USE hotelsync_db;

ALTER TABLE usuarios
  MODIFY rol ENUM('admin','recepcionista','cliente') NOT NULL DEFAULT 'recepcionista';
