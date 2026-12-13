import HabitacionCard from './HabitacionCard';

export default function PanelHabitaciones({ pisos, habitaciones, bloqueos, miSocketId, destacadas, onAbrir, hayFiltros, limpiarFiltros }) {
  if (habitaciones.length === 0) {
    return (
      <div className="vacio">
        <p>Ninguna habitación coincide con los filtros elegidos.</p>
        {hayFiltros && <button type="button" className="boton boton--suave" onClick={limpiarFiltros}>Quitar filtros</button>}
      </div>
    );
  }

  return (
    <div className="pisos">
      {pisos.map((p) => {
        const lista = habitaciones.filter((h) => h.piso === p.numero);
        if (lista.length === 0) return null;
        return (
          <section className="piso" key={p.id} aria-label={`Piso ${p.numero}`}>
            <h2 className="piso__titulo">Piso {p.numero}<span>{p.descripcion}</span></h2>
            <div className="tablero">
              {lista.map((h) => (
                <HabitacionCard key={h.id} habitacion={h} bloqueo={bloqueos[h.id]}
                  esMio={!!bloqueos[h.id] && bloqueos[h.id].socketId === miSocketId}
                  destacada={!!destacadas[h.id]} onAbrir={onAbrir} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
