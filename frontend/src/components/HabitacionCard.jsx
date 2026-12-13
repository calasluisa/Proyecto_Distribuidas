import { ETIQUETAS, dinero } from '../utils';

//tarjeta de habitacion
export default function HabitacionCard({ habitacion: h, bloqueo, esMio, destacada, onAbrir }) {
  let detalle;
  if (bloqueo) detalle = esMio ? 'La estás reservando' : `Reservando: ${bloqueo.usuario}`;
  else if (h.reservaActual) detalle = h.reservaActual.cliente;
  else detalle = `${dinero(h.precioBase)} por noche`;

  const clases = ['llave', `llave--${h.estado}`];
  if (bloqueo) clases.push('llave--bloqueada');
  if (destacada) clases.push('llave--nueva');

  return (
    <button type="button" className={clases.join(' ')} onClick={() => onAbrir(h.id)}
      aria-label={`Habitación ${h.numero}, ${h.tipo}, ${ETIQUETAS[h.estado]}`}>
      <span className="llave__numero">{h.numero}</span>
      <span className="llave__tipo">{h.tipo}</span>
      <span className="llave__capacidad">{h.capacidad === 1 ? '1 persona' : `${h.capacidad} personas`}</span>
      <span className="llave__estado">{ETIQUETAS[h.estado]}</span>
      <span className="llave__detalle">{detalle}</span>
    </button>
  );
}
