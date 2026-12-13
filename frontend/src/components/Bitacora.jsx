//actividad en vivo
export default function Bitacora({ eventos }) {
  return (
    <section className="bloque" aria-labelledby="titulo-actividad">
      <h2 id="titulo-actividad" className="bloque__titulo">Actividad en vivo</h2>
      {eventos.length === 0 ? (
        <p className="bloque__vacio">Todavía no hay actividad. Las reservas y cambios de estado aparecerán aquí al instante.</p>
      ) : (
        <ol className="bitacora" aria-live="polite">
          {eventos.map((e) => (
            <li key={e.id}>
              <time>{String(e.creadoEn).slice(11, 16)}</time>
              <span>{e.descripcion}{e.usuario ? <em> por {e.usuario}</em> : null}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
