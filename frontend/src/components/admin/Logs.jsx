import { useEffect, useState } from 'react';
import { api } from '../../api';
import Info from '../Info';

const NIVELES = ['error', 'warn', 'info', 'http', 'verbose', 'debug'];
const ETIQUETAS_NIVEL = { error: 'Error', warn: 'Advertencia', info: 'Información', http: 'Petición HTTP', verbose: 'Detallado', debug: 'Depuración' };
const BASICOS = ['timestamp', 'level', 'message', 'modulo'];

const hora = (t) => new Date(t).toLocaleTimeString('es-EC', { hour12: false });
const fechaLarga = (dia) => new Date(`${dia}T12:00:00`).toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

//detalle de una entrada
function Detalle({ entrada }) {
  const extras = Object.entries(entrada).filter(([k]) => !BASICOS.includes(k));
  return (
    <div className="logs__detalle">
      <dl>
        <dt>Fecha y hora</dt><dd>{new Date(entrada.timestamp).toLocaleString('es-EC', { hour12: false })}</dd>
        <dt>Nivel</dt><dd>{ETIQUETAS_NIVEL[entrada.level] || entrada.level}</dd>
        <dt>Módulo</dt><dd>{entrada.modulo}</dd>
        <dt>Mensaje</dt><dd>{entrada.message}</dd>
        {extras.filter(([k]) => k !== 'stack').map(([k, v]) => (
          <Fragmento key={k} clave={k} valor={v} />
        ))}
      </dl>
      {entrada.stack && <pre className="logs__pila">{entrada.stack}</pre>}
    </div>
  );
}

function Fragmento({ clave, valor }) {
  return (
    <>
      <dt>{clave}</dt>
      <dd>{typeof valor === 'object' ? <code>{JSON.stringify(valor, null, 2)}</code> : String(valor)}</dd>
    </>
  );
}

//logs por dia
export default function Logs() {
  const [resumen, setResumen] = useState(null);
  const [dia, setDia] = useState('');
  const [nivel, setNivel] = useState('');
  const [modulo, setModulo] = useState('');
  const [buscar, setBuscar] = useState('');
  const [texto, setTexto] = useState('');
  const [datos, setDatos] = useState({ total: 0, entradas: [] });
  const [abierta, setAbierta] = useState(null);
  const [error, setError] = useState('');
  const [recarga, setRecarga] = useState(0);

  //espera al escribir
  useEffect(() => {
    const t = setTimeout(() => setTexto(buscar.trim()), 300);
    return () => clearTimeout(t);
  }, [buscar]);

  useEffect(() => {
    api(`/admin/logs/resumen${dia ? `?dia=${dia}` : ''}`).then((r) => {
      setResumen(r.ok ? r : null);
      if (!r.ok && r.status !== 404) setError(r.error);
      if (r.ok && !dia) setDia(r.dia);
    });
  }, [dia, recarga]);

  useEffect(() => {
    if (!dia) return;
    const q = new URLSearchParams({ dia, limite: '300' });
    if (nivel) q.set('nivel', nivel);
    if (modulo) q.set('modulo', modulo);
    if (texto) q.set('buscar', texto);
    api(`/admin/logs?${q}`).then((r) => {
      if (r.ok) { setDatos(r); setError(''); } else { setDatos({ total: 0, entradas: [] }); setError(r.error); }
      setAbierta(null);
    });
  }, [dia, nivel, modulo, texto, recarga]);

  function cambiarDia(nuevo) {
    setDia(nuevo);
    setModulo('');
  }

  function limpiar() {
    setNivel('');
    setModulo('');
    setBuscar('');
  }

  const modulos = resumen ? Object.keys(resumen.porModulo).sort() : [];
  const filtrando = nivel || modulo || texto;

  return (
    <div className="admin-grid admin-grid--logs">
      <section className="bloque">
        <h2 className="bloque__titulo">
          Resumen del día
          <Info texto="Haz clic en un nivel o un módulo para filtrar las entradas. Los archivos se guardan 14 días." />
        </h2>
        {!resumen ? <p className="bloque__vacio">Todavía no hay logs.</p> : (
          <>
            <label className="campo"><span>Día</span>
              <select value={dia} onChange={(e) => cambiarDia(e.target.value)}>
                {resumen.dias.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
            <p className="admin-ayuda">{fechaLarga(resumen.dia)} · {resumen.total} entradas</p>
            <h3 className="subtitulo">Por nivel</h3>
            <ul className="conteo conteo--filtro">
              {NIVELES.filter((n) => resumen.porNivel[n]).map((n) => (
                <li key={n}>
                  <button type="button" aria-pressed={nivel === n} onClick={() => setNivel(nivel === n ? '' : n)}>
                    <span className={`nivel nivel--${n}`}>{ETIQUETAS_NIVEL[n]}</span><strong>{resumen.porNivel[n]}</strong>
                  </button>
                </li>
              ))}
            </ul>
            <h3 className="subtitulo">Por módulo</h3>
            <ul className="conteo conteo--filtro">
              {Object.entries(resumen.porModulo).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
                <li key={k}>
                  <button type="button" aria-pressed={modulo === k} onClick={() => setModulo(modulo === k ? '' : k)}>
                    <span>{k}</span><strong>{v}</strong>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="bloque">
        <h2 className="bloque__titulo">Entradas <span className="bloque__cuenta">{datos.total}</span></h2>
        <p className="admin-ayuda logs__leyenda">Las advertencias registran solicitudes rechazadas (4xx); los errores registran fallos internos (5xx).</p>
        <div className="filtros__fila filtros-tabla">
          <label className="selector"><span>Nivel</span>
            <select value={nivel} onChange={(e) => setNivel(e.target.value)}>
              <option value="">Todos</option>
              {NIVELES.map((n) => <option key={n} value={n}>{ETIQUETAS_NIVEL[n]}</option>)}
            </select>
          </label>
          <label className="selector"><span>Módulo</span>
            <select value={modulo} onChange={(e) => setModulo(e.target.value)}>
              <option value="">Todos</option>
              {modulos.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label className="selector"><span>Buscar</span>
            <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="texto, requestId, usuario…" />
          </label>
          {filtrando && <button type="button" className="boton boton--texto" onClick={limpiar}>Quitar filtros</button>}
          <button type="button" className="boton boton--suave" onClick={() => setRecarga((n) => n + 1)}>Actualizar</button>
        </div>
        {datos.total > datos.entradas.length && (
          <p className="admin-ayuda">Se muestran las {datos.entradas.length} más recientes de {datos.total}. Usa los filtros para acotar.</p>
        )}
        {error && <p className="mensaje mensaje--error" role="alert">{error}</p>}
        <ol className="logs">
          {datos.entradas.map((e, i) => {
            const clave = `${e.timestamp}-${i}`;
            const abiertaAqui = abierta === clave;
            return (
              <li key={clave} className={`logs__fila logs__fila--${e.level}`}>
                <button type="button" className="logs__resumen" aria-expanded={abiertaAqui} onClick={() => setAbierta(abiertaAqui ? null : clave)}>
                  <time>{hora(e.timestamp)}</time>
                  <span className={`nivel nivel--${e.level}`}>{ETIQUETAS_NIVEL[e.level] || e.level}</span>
                  <span className="logs__modulo">{e.modulo}</span>
                  <span className="logs__mensaje">{e.message}</span>
                </button>
                {abiertaAqui && <Detalle entrada={e} />}
              </li>
            );
          })}
        </ol>
        {datos.entradas.length === 0 && !error && <p className="bloque__vacio">No hay entradas con ese filtro.</p>}
      </section>
    </div>
  );
}
