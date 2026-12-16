import { ETIQUETAS, dinero } from '../utils';
import { imagenesHabitacion } from '../utils/habitacionImagen';

//tarjeta de habitacion
export default function HabitacionCard({ habitacion: h, bloqueo, esMio, destacada, onAbrir }) {
  let detalle;
  if (bloqueo) detalle = esMio ? 'La estás reservando' : `Reservando: ${bloqueo.usuario}`;
  else if (h.reservaActual) detalle = h.reservaActual.cliente;
  else detalle = `${dinero(h.precioBase)} por noche`;

  const clases = ['llave', `llave--${h.estado}`];
  if (bloqueo) clases.push('llave--bloqueada');
  if (destacada) clases.push('llave--nueva');
  const portada = imagenesHabitacion(h.tipo)[0];

  return (
    <button type="button" className={clases.join(' ')} onClick={() => onAbrir(h.id)}
      aria-label={`Habitación ${h.numero}, ${h.tipo}, ${ETIQUETAS[h.estado]}, ${dinero(h.precioBase)} por noche`}>
      <span className="llave__imagen">
        <img src={portada} alt={`Vista de referencia de habitación ${h.tipo}`} loading="lazy" />
        <span className={`llave__estado llave__estado--${h.estado}`}>{ETIQUETAS[h.estado]}</span>
        {bloqueo && <span className="llave__bloqueo">{esMio ? 'Tu reserva en curso' : 'En proceso'}</span>}
      </span>
      <span className="llave__contenido">
        <span className="llave__encabezado">
          <span className="llave__numero">Habitación {h.numero}</span>
          <span className="llave__precio">{dinero(h.precioBase)}<small> / noche</small></span>
        </span>
        <span className="llave__tipo">{h.tipo}</span>
        <span className="llave__capacidad">{h.capacidad === 1 ? '1 persona' : `${h.capacidad} personas`}</span>
        <span className="llave__detalle">{detalle}</span>
        <span className="llave__ver">Ver habitación <span aria-hidden="true">→</span></span>
      </span>
    </button>
  );
}
