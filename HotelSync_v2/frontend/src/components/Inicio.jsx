import { useEffect, useState } from 'react';
import { crearSocketPublico } from '../socket';
import { dinero } from '../utils';

//pantalla publica de inicio
export default function Inicio({ alEntrar }) {
  const [datos, setDatos] = useState(null);
  const [conectado, setConectado] = useState(false);

  useEffect(() => {
    const socket = crearSocketPublico();
    socket.on('connect', () => setConectado(true));
    socket.on('disconnect', () => setConectado(false));
    socket.on('connect_error', () => setConectado(false));
    socket.on('disponibilidad', setDatos);
    return () => {
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, []);

  return (
    <main className="inicio">
      <header className="inicio__cabecera">
        <div className="cabecera__marca">
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
            <circle cx="7.5" cy="12" r="4.2" fill="none" stroke="currentColor" strokeWidth="2.2" />
            <path d="M11.7 12h9.3M17.5 12v3.6M20.8 12v2.4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          </svg>
          <span>HotelSync</span>
        </div>
        <button type="button" className="boton boton--principal" onClick={alEntrar}>Iniciar sesión</button>
      </header>

      <section className="inicio__principal">
        <p className="inicio__etiqueta">Disponibles hoy</p>
        <p className="inicio__numero" aria-live="polite">{datos ? datos.disponibles : '–'}</p>
        <p className="inicio__total">{datos ? `de ${datos.total} habitaciones` : 'Cargando…'}</p>
        <span className={`conexion ${conectado ? 'conexion--ok' : 'conexion--caida'}`}>
          <span className="conexion__punto" aria-hidden="true" />
          {conectado ? 'Actualizado en tiempo real' : 'Conectando…'}
        </span>
      </section>

      {datos && (
        <section className="inicio__tipos" aria-label="Disponibilidad por tipo">
          {datos.porTipo.map((t) => (
            <div key={t.tipo} className={`tipo ${t.disponibles === 0 ? 'tipo--agotado' : ''}`}>
              <h2>{t.tipo}</h2>
              <p className="tipo__numero">{t.disponibles}<span> / {t.total}</span></p>
              <p className="tipo__detalle">
                {t.capacidad === 1 ? '1 persona' : `${t.capacidad} personas`} · desde {dinero(t.precioBase)} la noche
              </p>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
