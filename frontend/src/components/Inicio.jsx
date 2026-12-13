import { useEffect, useState } from 'react';
import { crearSocketPublico } from '../socket';
import { dinero } from '../utils';
import hotelHero from '../assets/hotel-hero.svg';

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
        <div className="inicio__accesos">
          <button type="button" className="boton boton--texto" onClick={() => alEntrar('personal')}>Personal del hotel</button>
          <button type="button" className="boton boton--principal" onClick={() => alEntrar('cliente')}>Iniciar sesión</button>
        </div>
      </header>

      <section className="inicio__hero">
        <div className="inicio__hero-texto">
          <p className="inicio__etiqueta">Descanso, comodidad y atención cercana</p>
          <h1>Tu próxima estadía<br /><span>empieza aquí.</span></h1>
          <p className="inicio__descripcion">Encuentra el espacio ideal para descansar. Explora nuestras habitaciones y reserva de forma sencilla.</p>
          <button type="button" className="boton boton--laton" onClick={() => alEntrar('cliente')}>Reserva tu habitación</button>
          <span className={`conexion ${conectado ? 'conexion--ok' : 'conexion--caida'}`}>
            <span className="conexion__punto" aria-hidden="true" />
            {conectado ? 'Disponibilidad actualizada en tiempo real' : 'Conectando con disponibilidad…'}
          </span>
        </div>
        <div className="inicio__hero-imagen">
          <img src={hotelHero} alt="Ilustración de un hotel junto al mar al atardecer" />
          <div className="inicio__tarjeta-disponibilidad" aria-live="polite">
            <span>Disponibles hoy</span>
            <strong>{datos ? datos.disponibles : '–'}</strong>
            <span>{datos ? `de ${datos.total} habitaciones` : 'habitaciones'}</span>
          </div>
        </div>
      </section>

      <section className="inicio__disponibilidad" aria-labelledby="titulo-disponibilidad">
        <div className="inicio__disponibilidad-cabecera">
          <div>
            <p className="inicio__subtitulo">Encuentra tu espacio</p>
            <h2 id="titulo-disponibilidad">Habitaciones para cada viaje</h2>
          </div>
          <p>Consulta disponibilidad y tarifas por noche.</p>
        </div>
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
      {!datos && <p className="inicio__cargando">Cargando opciones de habitación…</p>}
      </section>
    </main>
  );
}
