import { useEffect, useState } from 'react';
import { api } from '../../api';
import { dinero } from '../../utils';
import Info from '../Info';

const CONTADORES = [
  ['disponible', 'Disponibles'], ['reservada', 'Reservadas'], ['ocupada', 'Ocupadas'],
  ['limpieza', 'En limpieza'], ['mantenimiento', 'Mantenimiento'],
];

//contadores y acciones
export default function Resumen({ version, avisar }) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let vigente = true;
    api('/admin/estadisticas').then((r) => {
      if (!vigente) return;
      if (r.ok) { setDatos(r); setError(''); } else setError(r.error);
    });
    return () => { vigente = false; };
  }, [version]);

  async function liberar() {
    if (!window.confirm('¿Liberar todos los apartados temporales de 60 s?\n(Las reservas confirmadas no se tocan)')) return;
    const r = await api('/admin/liberar-bloqueos', { metodo: 'POST' });
    avisar(r.ok ? `Bloqueos liberados: ${r.liberados}` : r.error, r.ok ? 'ok' : 'error');
  }

  async function resetear() {
    if (!window.confirm('¿Resetear el hotel?\n\nSe CANCELARÁN todas las reservas vigentes y TODAS las habitaciones volverán a "disponible". Esta acción no se puede deshacer.')) return;
    const r = await api('/admin/reset', { metodo: 'POST' });
    avisar(r.ok ? `Hotel reseteado: ${r.reservasCanceladas} reservas canceladas.` : r.error, r.ok ? 'ok' : 'error');
  }

  if (error) return <p className="mensaje mensaje--error">{error}</p>;
  if (!datos) return <p className="cargando">Cargando…</p>;

  return (
    <>
      <div className="admin-stats">
        {CONTADORES.map(([clave, texto]) => (
          <div key={clave} className={`stat stat--${clave}`}><div className="stat__numero">{datos.porEstado[clave]}</div>{texto}</div>
        ))}
        <div className="stat"><div className="stat__numero">{datos.ocupacion}%</div>Ocupación</div>
        <div className="stat"><div className="stat__numero">{datos.reservasVigentes}</div>Reservas vigentes</div>
        <div className="stat"><div className="stat__numero">{dinero(datos.ingresos)}</div>Ingresos</div>
      </div>

      <div className="admin-acciones">
        <span className="accion-info">
          <button type="button" className="boton admin-boton--aviso" onClick={liberar}>
            Liberar bloqueos temporales ({datos.bloqueos})
          </button>
          <Info texto="Quita los apartados de 60 s que dejan los recepcionistas mientras llenan una reserva. No afecta a las reservas confirmadas." />
        </span>
        <span className="accion-info">
          <button type="button" className="boton admin-boton--peligro" onClick={resetear}>Resetear hotel</button>
          <Info texto="Cancela todas las reservas vigentes y deja todas las habitaciones disponibles, en una sola transacción. Queda registrado en la auditoría." />
        </span>
      </div>
    </>
  );
}
