import { useEffect, useState } from 'react';
import { api } from '../../api';
import { fechaHora } from '../../utils';

const CAMPOS = { cedula: 'Cédula', nombre: 'Nombre', correo: 'Correo', telefono: 'Teléfono' };

//cambios de cedula o nombre
export default function CambiosSensibles({ version, avisar }) {
  const [estado, setEstado] = useState('pendiente');
  const [datos, setDatos] = useState({ pendientes: 0, cambios: [] });
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    api(`/admin/cambios-sensibles?estado=${estado}`).then((r) => { if (r.ok) setDatos(r); });
  }, [estado, version, recarga]);

  async function revisar(c) {
    const r = await api(`/admin/cambios-sensibles/${c.id}/revisado`, { metodo: 'PATCH' });
    avisar(r.ok ? 'Cambio marcado como revisado.' : r.error, r.ok ? 'ok' : 'error');
    setRecarga((n) => n + 1);
  }

  return (
    <section className="bloque">
      <h2 className="bloque__titulo">Cambios sensibles <span className="bloque__cuenta">{datos.pendientes} pendientes</span></h2>
      <p className="admin-ayuda">Cambios de cédula o nombre de clientes hechos por recepción. Si alguno está mal, corrígelo desde Clientes.</p>
      <div className="segmentos filtros-tabla" role="group" aria-label="Estado">
        {[['pendiente', 'Pendientes'], ['revisado', 'Revisados'], ['todos', 'Todos']].map(([v, t]) => (
          <button key={v} type="button" aria-pressed={estado === v} onClick={() => setEstado(v)}>{t}</button>
        ))}
      </div>
      {datos.cambios.length === 0 && <p className="bloque__vacio">No hay cambios en esta lista.</p>}
      <ul className="cambios">
        {datos.cambios.map((c) => {
          const d = c.detalle || {};
          const campos = (d.campos || []).filter((k) => d.antes && d.despues);
          return (
            <li key={c.id} className={`cambio ${c.revisadoPor ? 'cambio--revisado' : ''}`}>
              <div className="cambio__cabecera">
                <strong>{c.descripcion}</strong>
                <span>{fechaHora(c.creadoEn)} · IP {c.ip || '-'}</span>
              </div>
              <table className="conflicto__tabla">
                <thead><tr><th /><th>Antes</th><th>Después</th></tr></thead>
                <tbody>
                  {campos.map((k) => (
                    <tr key={k} className={k === 'cedula' || k === 'nombre' ? 'conflicto__distinto' : ''}>
                      <th>{CAMPOS[k] || k}</th><td>{d.antes[k] || '-'}</td><td>{d.despues[k] || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mensaje">Motivo: {d.motivo || '-'}</p>
              <div className="cambio__pie">
                {c.revisadoPor
                  ? <span className="mensaje">Revisado por {c.revisadoPor} el {fechaHora(c.revisadoEn)}</span>
                  : <button type="button" className="boton boton--principal" onClick={() => revisar(c)}>Marcar como revisado</button>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
