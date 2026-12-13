import { useState } from 'react';
import { fechaLarga, ROLES } from '../utils';
import CambioContrasena from './CambioContrasena';

export default function Header({ usuario, conectado, hoy, vista, setVista, esAdmin, salir, actualizarSesion }) {
  const [cambioContrasena, setCambioContrasena] = useState(false);

  return (
    <>
      <header className="cabecera">
        <div className="cabecera__marca">
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
            <circle cx="7.5" cy="12" r="4.2" fill="none" stroke="currentColor" strokeWidth="2.2" />
            <path d="M11.7 12h9.3M17.5 12v3.6M20.8 12v2.4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          </svg>
          <span>HotelSync</span>
        </div>

        {esAdmin && (
          <nav className="segmentos" aria-label="Vistas">
            <button type="button" aria-pressed={vista === 'panel'} onClick={() => setVista('panel')}>Recepción</button>
            <button type="button" aria-pressed={vista === 'admin'} onClick={() => setVista('admin')}>Administración</button>
          </nav>
        )}

        <p className="cabecera__fecha">{hoy ? `Hoy es ${fechaLarga(hoy)}` : ''}</p>
        <div className="cabecera__estado">
          <span className={`conexion ${conectado ? 'conexion--ok' : 'conexion--caida'}`} role="status">
            <span className="conexion__punto" aria-hidden="true" />
            {conectado ? 'En línea' : 'Reconectando…'}
          </span>
          <span className="cabecera__usuario">
            {usuario.nombre}
            <span className={`rol rol--${usuario.rol}`}>{ROLES[usuario.rol]}</span>
          </span>
          <button type="button" className="boton boton--texto" onClick={() => setCambioContrasena(true)}>
            {usuario.contrasenaConfigurada ? 'Cambiar contraseña' : 'Configurar contraseña'}
          </button>
          <button type="button" className="boton boton--texto" onClick={salir}>Cerrar sesión</button>
        </div>
      </header>
      {cambioContrasena && (
        <CambioContrasena usuario={usuario} onCerrar={() => setCambioContrasena(false)}
          onCompletar={(sesion) => { actualizarSesion(sesion); setCambioContrasena(false); }} />
      )}
    </>
  );
}
