import { Fragment, useEffect, useState } from 'react';
import { api } from '../../api';
import { fechaHora } from '../../utils';

const ENTIDADES = ['', 'reserva', 'habitacion', 'cliente', 'usuario', 'sistema'];

//nombres legibles de acciones
const ACCIONES = {
  crear: 'Crear', editar: 'Editar', eliminar: 'Eliminar', cancelar: 'Cancelar reserva',
  login: 'Inicio de sesión', login_fallido: 'Inicio de sesión fallido',
  checkin: 'Check-in', checkout: 'Check-out', 'limpieza-terminada': 'Limpieza terminada',
  'mantenimiento-on': 'Inicio de mantenimiento', 'mantenimiento-off': 'Fin de mantenimiento',
  reset: 'Reseteo del hotel', liberar_bloqueos: 'Liberar bloqueos',
  editar_sensible: 'Cambio de cédula o nombre', revisar_cambio: 'Revisión de cambio sensible',
};
const nombreAccion = (a) => ACCIONES[a] || a;

//registro de auditoria
export default function Auditoria() {
  const [filtros, setFiltros] = useState({ entidad: '', accion: '', desde: '', hasta: '' });
  const [filas, setFilas] = useState([]);
  const [abierta, setAbierta] = useState(null);
  const [error, setError] = useState('');
  const [acciones, setAcciones] = useState([]);

  //acciones registradas
  useEffect(() => {
    api('/admin/auditoria/acciones').then((r) => { if (r.ok) setAcciones(r.datos); });
  }, []);

  useEffect(() => {
    const q = new URLSearchParams(Object.entries(filtros).filter(([, v]) => v)).toString();
    api(`/admin/auditoria${q ? `?${q}` : ''}`).then((r) => {
      if (r.ok) { setFilas(r.datos); setError(''); } else setError(r.error);
    });
  }, [filtros]);

  const campo = (nombre) => (e) => setFiltros({ ...filtros, [nombre]: e.target.value });

  return (
    <section className="bloque">
      <h2 className="bloque__titulo">Auditoría <span className="bloque__cuenta">{filas.length}</span></h2>
      <div className="filtros__fila filtros-tabla">
        <label className="selector"><span>Entidad</span>
          <select value={filtros.entidad} onChange={campo('entidad')}>
            {ENTIDADES.map((e) => <option key={e} value={e}>{e || 'Todas'}</option>)}
          </select>
        </label>
        <label className="selector"><span>Acción</span>
          <select value={filtros.accion} onChange={campo('accion')}>
            <option value="">Todas</option>
            {acciones.map((a) => <option key={a} value={a}>{nombreAccion(a)}</option>)}
          </select>
        </label>
        <label className="selector"><span>Desde</span><input type="date" value={filtros.desde} onChange={campo('desde')} /></label>
        <label className="selector"><span>Hasta</span><input type="date" value={filtros.hasta} onChange={campo('hasta')} /></label>
      </div>
      {error && <p className="mensaje mensaje--error">{error}</p>}
      <div className="tabla-envoltura">
        <table className="tabla">
          <thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Entidad</th><th>Descripción</th><th>IP</th></tr></thead>
          <tbody>
            {filas.map((f) => (
              <Fragment key={f.id}>
                <tr className="tabla__fila-clic" onClick={() => setAbierta(abierta === f.id ? null : f.id)}>
                  <td className="tabla__fecha">{fechaHora(f.creadoEn)}</td>
                  <td>{f.usuario || '-'}</td>
                  <td>{nombreAccion(f.accion)}</td>
                  <td>{f.entidad}{f.entidadId ? ` #${f.entidadId}` : ''}</td>
                  <td>{f.descripcion}</td>
                  <td>{f.ip}</td>
                </tr>
                {abierta === f.id && f.detalle && (
                  <tr className="tabla__detalle"><td colSpan={6}><pre>{JSON.stringify(f.detalle, null, 2)}</pre></td></tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="admin-ayuda">Haz clic en una fila para ver el detalle (valores antes y después, habitaciones, totales).</p>
    </section>
  );
}
