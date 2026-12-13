import { useState } from 'react';
import { fechaLarga, ROLES } from '../utils';
import CambioContrasena from './CambioContrasena';
import Perfil from './Perfil';

export default function Header({ usuario, conectado, hoy, vista, setVista, esAdmin, salir, actualizarSesion, pendientes = 0 }) {
  const [cambioContrasena, setCambioContrasena] = useState(false);
  const [verPerfil, setVerPerfil] = useState(false);
  const esCliente = usuario.rol === 'cliente';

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

        {!esCliente && (
          <nav className="segmentos" aria-label="Vistas">
            <button type="button" aria-pressed={vista === 'panel'} onClick={() => setVista('panel')}>Recepción</button>
            <button type="button" aria-pressed={vista === 'clientes'} onClick={() => setVista('clientes')}>Clientes</button>
            {esAdmin && (
              <button type="button" aria-pressed={vista === 'admin'} onClick={() => setVista('admin')}>
                Administración{pendientes > 0 && <span className="contador">{pendientes}</span>}
              </button>
            )}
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
          {esCliente && (
            <button type="button" className="boton boton--texto" onClick={() => setVerPerfil(true)}>Mi perfil</button>
          )}
          <button type="button" className="boton boton--texto" onClick={() => setCambioContrasena(true)}>
            {usuario.contrasenaConfigurada ? 'Cambiar contraseña' : 'Configurar contraseña'}
          </button>
          <button type="button" className="boton boton--texto" onClick={salir}>Cerrar sesión</button>
        </div>
      </header>
      {verPerfil && <Perfil usuario={usuario} onCerrar={() => setVerPerfil(false)} />}
      {cambioContrasena && (
        <CambioContrasena usuario={usuario} onCerrar={() => setCambioContrasena(false)}
          onCompletar={(sesion) => { actualizarSesion(sesion); setCambioContrasena(false); }} />
      )}
    </>
  );
}
