import { useEffect, useState } from 'react';
import { api } from '../../api';

const NIVELES = ['error', 'warn', 'info', 'http', 'debug'];

//logs del dia
export default function Logs() {
  const [resumen, setResumen] = useState(null);
  const [entradas, setEntradas] = useState([]);
  const [nivel, setNivel] = useState('warn');
  const [buscar, setBuscar] = useState('');
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    api('/admin/logs/resumen').then((r) => setResumen(r.ok ? r : null));
    const q = new URLSearchParams({ nivel, limite: '150', ...(buscar ? { buscar } : {}) }).toString();
    api(`/admin/logs?${q}`).then((r) => setEntradas(r.ok ? r.entradas : []));
  }, [nivel, buscar, recarga]);

  return (
    <div className="admin-grid admin-grid--logs">
      <section className="bloque">
        <h2 className="bloque__titulo">Resumen del día</h2>
        {!resumen ? <p className="bloque__vacio">Todavía no hay logs.</p> : (
          <>
            <p className="admin-ayuda">Archivo: <code>{resumen.archivo}</code> · {resumen.total} entradas</p>
            <h3 className="subtitulo">Por nivel</h3>
            <ul className="conteo">
              {Object.entries(resumen.porNivel).map(([k, v]) => <li key={k}><span className={`nivel nivel--${k}`}>{k}</span><strong>{v}</strong></li>)}
            </ul>
            <h3 className="subtitulo">Por módulo</h3>
            <ul className="conteo">
              {Object.entries(resumen.porModulo).map(([k, v]) => <li key={k}><span>{k}</span><strong>{v}</strong></li>)}
            </ul>
          </>
        )}
      </section>

      <section className="bloque">
        <h2 className="bloque__titulo">Entradas recientes</h2>
        <div className="filtros__fila filtros-tabla">
          <label className="selector"><span>Nivel mínimo</span>
            <select value={nivel} onChange={(e) => setNivel(e.target.value)}>
              {NIVELES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="selector"><span>Buscar</span>
            <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="texto, requestId, usuario…" />
          </label>
          <button type="button" className="boton boton--suave" onClick={() => setRecarga((n) => n + 1)}>Actualizar</button>
        </div>
        <ol className="logs">
          {entradas.map((e, i) => {
            const { timestamp, level, message, modulo, ...meta } = e;
            return (
              <li key={`${timestamp}-${i}`}>
                <time>{new Date(timestamp).toLocaleTimeString('es-EC', { hour12: false })}</time>
                <span className={`nivel nivel--${level}`}>{level}</span>
                <span className="logs__modulo">{modulo || 'app'}</span>
                <span className="logs__mensaje">{message}
                  {Object.keys(meta).length > 0 && <code className="logs__meta">{JSON.stringify(meta)}</code>}
                </span>
              </li>
            );
          })}
        </ol>
        {entradas.length === 0 && <p className="bloque__vacio">No hay entradas con ese filtro.</p>}
      </section>
    </div>
  );
}
