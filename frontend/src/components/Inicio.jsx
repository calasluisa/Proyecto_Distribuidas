import { useEffect, useRef, useState } from 'react';
import { crearSocketPublico } from '../socket';
import { dinero } from '../utils';
import { imagenesHabitacion } from '../utils/habitacionImagen';
import hotelHero from '../assets/hotel-hero.svg';

//pantalla publica de inicio
export default function Inicio({ alEntrar }) {
  const [datos, setDatos] = useState(null);
  const [conectado, setConectado] = useState(false);
  const [detalle, setDetalle] = useState(null);
  const [fotoActiva, setFotoActiva] = useState(0);
  const dialogo = useRef(null);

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

  useEffect(() => {
    if (detalle && dialogo.current && !dialogo.current.open) dialogo.current.showModal();
  }, [detalle]);

  function abrirDetalle(tipo) {
    setFotoActiva(0);
    setDetalle(tipo);
  }

  const fotos = detalle ? imagenesHabitacion(detalle.tipo) : [];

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
              <button type="button" className="tipo__foto" onClick={() => abrirDetalle(t)}
                aria-label={`Ver detalles y fotos de habitación ${t.tipo}`}>
                <img src={imagenesHabitacion(t.tipo)[0]} alt={`Habitación ${t.tipo}`} loading="lazy" />
                <span>Ver detalles</span>
              </button>
              <div className="tipo__contenido">
                <h2>{t.tipo}</h2>
                <p className="tipo__numero">{t.disponibles}<span> / {t.total}</span></p>
                <p className="tipo__detalle">
                  {t.capacidad === 1 ? '1 persona' : `${t.capacidad} personas`} · desde {dinero(t.precioBase)} la noche
                </p>
              </div>
            </div>
          ))}
        </section>
      )}
      {!datos && <p className="inicio__cargando">Cargando opciones de habitación…</p>}
      </section>

      <dialog ref={dialogo} className="modal inicio__modal"
        onClose={() => setDetalle(null)}
        onClick={(e) => { if (e.target === dialogo.current) dialogo.current.close(); }}
        aria-labelledby="titulo-detalle-tipo">
        {detalle && (
          <>
            <div className="modal__cabecera">
              <div>
                <h2 id="titulo-detalle-tipo">{detalle.tipo}</h2>
                <p>{detalle.capacidad === 1 ? '1 persona' : `${detalle.capacidad} personas`} · desde {dinero(detalle.precioBase)} por noche</p>
              </div>
              <span className="modal__estado">{detalle.disponibles} disponibles</span>
            </div>
            <figure className="modal__foto">
              <img src={fotos[fotoActiva]} alt={`Habitación ${detalle.tipo}, vista ${fotoActiva + 1}`} />
              <figcaption>{detalle.tipo} · Vista {fotoActiva + 1} de {fotos.length}</figcaption>
            </figure>
            <div className="modal__galeria" aria-label={`Fotos de habitación ${detalle.tipo}`}>
              {fotos.map((foto, indice) => (
                <button key={foto} type="button" className="modal__miniatura" aria-label={`Ver foto ${indice + 1}`}
                  aria-pressed={fotoActiva === indice} onClick={() => setFotoActiva(indice)}>
                  <img src={foto} alt="" />
                </button>
              ))}
            </div>
            <div className="modal__cuerpo">
              <p className="modal__servicios">
                {detalle.disponibles} de {detalle.total} habitaciones disponibles. Inicia sesión para consultar habitaciones y reservar.
              </p>
              <button type="button" className="boton boton--laton" onClick={() => { dialogo.current.close(); alEntrar('cliente'); }}>
                Iniciar sesión para reservar
              </button>
            </div>
            <button type="button" className="modal__cerrar boton boton--texto" onClick={() => dialogo.current.close()}>Cerrar</button>
          </>
        )}
      </dialog>
    </main>
  );
}
