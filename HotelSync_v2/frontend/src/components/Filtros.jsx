import { ESTADOS, ETIQUETAS } from '../utils';

export default function Filtros({ filtros, setFiltros, pisos, tipos, conteos }) {
  const cambiar = (campo, valor) => setFiltros({ ...filtros, [campo]: valor });

  return (
    <section className="filtros" aria-label="Filtros del panel">
      <div className="filtros__fila">
        <div className="segmentos" role="group" aria-label="Piso">
          <button type="button" aria-pressed={filtros.piso === 'todos'} onClick={() => cambiar('piso', 'todos')}>Todos</button>
          {pisos.map((p) => (
            <button key={p.id} type="button" aria-pressed={filtros.piso === p.numero} onClick={() => cambiar('piso', p.numero)}>
              Piso {p.numero}
            </button>
          ))}
        </div>
        <label className="selector">
          <span>Tipo</span>
          <select value={filtros.tipo} onChange={(e) => cambiar('tipo', e.target.value === 'todos' ? 'todos' : Number(e.target.value))}>
            <option value="todos">Todos los tipos</option>
            {tipos.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
          </select>
        </label>
      </div>
      <div className="leyenda" role="group" aria-label="Estado">
        {ESTADOS.map((e) => (
          <button key={e} type="button" className={`ficha ficha--${e}`}
            aria-pressed={filtros.estado === e} onClick={() => cambiar('estado', filtros.estado === e ? 'todos' : e)}>
            <span className="ficha__color" aria-hidden="true" />
            {ETIQUETAS[e]}
            <strong>{conteos[e] || 0}</strong>
          </button>
        ))}
      </div>
    </section>
  );
}
