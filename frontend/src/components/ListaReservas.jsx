import { ETIQUETAS_RESERVA, fechaCorta, numerosHabitaciones } from '../utils';

export default function ListaReservas({ reservas, onAbrir, onCancelar, titulo = 'Reservas vigentes', esCliente }) {
  return (
    <section className="bloque" aria-labelledby="titulo-reservas">
      <h2 id="titulo-reservas" className="bloque__titulo">{titulo} <span className="bloque__cuenta">{reservas.length}</span></h2>
      {reservas.length === 0 ? (
        <p className="bloque__vacio">{esCliente
          ? 'Todavía no tienes reservas. Abre una habitación para crear la primera.'
          : 'No hay reservas vigentes. Abre una habitación para crear la primera.'}</p>
      ) : (
        <ul className="reservas">
          {reservas.map((r) => (
            <li key={r.id} className="reserva">
              <button type="button" className="reserva__abrir" onClick={() => onAbrir(r)}>
                <span className="reserva__hab">{numerosHabitaciones(r)}</span>
                <span className="reserva__datos">
                  <strong>{r.cliente}</strong>
                  <span>del {fechaCorta(r.fechaEntrada)} al {fechaCorta(r.fechaSalida)} · #{r.id}</span>
                </span>
              </button>
              <span className={`insignia insignia--${r.estado}`}>{ETIQUETAS_RESERVA[r.estado]}</span>
              {r.estado === 'activa' && (
                <button type="button" className="boton boton--texto boton--peligro" onClick={() => onCancelar(r)}>Cancelar</button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
