import { Fragment, useEffect, useState } from 'react';
import { api } from '../../api';
import { ETIQUETAS, dinero } from '../../utils';
import Info from '../Info';

const NUEVA = { pisoId: '', tipoId: '' };

//gestion de habitaciones
export default function Habitaciones({ avisar, version }) {
  const [datos, setDatos] = useState({ pisos: [], tipos: [], habitaciones: [] });
  const [form, setForm] = useState(NUEVA);
  const [editando, setEditando] = useState(null);
  const [error, setError] = useState(null);
  const [nuevoPiso, setNuevoPiso] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    api('/habitaciones/gestion').then((r) => { if (r.ok) setDatos(r); else setError({ error: r.error }); });
  }, [recarga, version]);

  const recargar = () => setRecarga((n) => n + 1);
  const { pisos, tipos, habitaciones } = datos;
  const pisoElegido = pisos.find((p) => p.id === Number(form.pisoId));
  const siguientePiso = pisos.reduce((max, p) => Math.max(max, p.numero), 0) + 1;

  async function crear(e) {
    e.preventDefault();
    setError(null);
    setOcupado(true);
    const r = await api('/habitaciones', { metodo: 'POST', cuerpo: { pisoId: Number(form.pisoId), tipoId: Number(form.tipoId) } });
    setOcupado(false);
    if (!r.ok) return setError(r);
    avisar(`Habitación ${r.numero} creada.`);
    setForm({ ...form, tipoId: '' });
    recargar();
  }

  async function agregarPiso() {
    setOcupado(true);
    const r = await api('/habitaciones/pisos', { metodo: 'POST' });
    setOcupado(false);
    setNuevoPiso(false);
    avisar(r.ok ? `${r.descripcion} agregado.` : r.error, r.ok ? 'ok' : 'error');
    if (r.ok) {
      setForm({ ...form, pisoId: String(r.id) });
      recargar();
    }
  }

  async function guardarTipo(h) {
    const r = await api(`/habitaciones/${h.id}`, { metodo: 'PUT', cuerpo: { tipoId: Number(editando.tipoId) } });
    avisar(r.ok ? `La habitación ${h.numero} ahora es ${r.tipo}.` : r.error, r.ok ? 'ok' : 'error');
    if (r.ok) {
      setEditando(null);
      recargar();
    }
  }

  async function eliminar(h) {
    if (!window.confirm(`¿Eliminar la habitación ${h.numero}?\n\nNunca tuvo reservas. Esta acción no se puede deshacer.`)) return;
    const r = await api(`/habitaciones/${h.id}`, { metodo: 'DELETE' });
    avisar(r.ok ? `Habitación ${h.numero} eliminada.` : r.error, r.ok ? 'ok' : 'error');
    recargar();
  }

  async function aMantenimiento(h) {
    const r = await api(`/habitaciones/${h.id}/estado`, { metodo: 'PATCH', cuerpo: { accion: 'mantenimiento-on' } });
    avisar(r.ok ? `La habitación ${h.numero} pasó a mantenimiento.` : r.error, r.ok ? 'ok' : 'error');
    if (r.ok) recargar();
  }

  function acciones(h) {
    if (editando && editando.id === h.id) {
      return (
        <>
          <button type="button" className="boton boton--texto" onClick={() => guardarTipo(h)}
            disabled={Number(editando.tipoId) === h.tipoId}>Guardar</button>
          <button type="button" className="boton boton--texto" onClick={() => setEditando(null)}>Cancelar</button>
        </>
      );
    }
    const alojado = h.estadoFisico === 'ocupada';
    return (
      <>
        <button type="button" className="boton boton--texto" disabled={alojado}
          title={alojado ? 'Tiene un huésped alojado' : undefined}
          onClick={() => setEditando({ id: h.id, tipoId: h.tipoId })}>Cambiar tipo</button>
        {h.reservas === 0 && (
          <button type="button" className="boton boton--texto boton--peligro" onClick={() => eliminar(h)}>Eliminar</button>
        )}
        {h.reservas > 0 && (h.estadoFisico === 'disponible' || h.estadoFisico === 'limpieza') && (
          <button type="button" className="boton boton--texto" onClick={() => aMantenimiento(h)}>Enviar a mantenimiento</button>
        )}
      </>
    );
  }

  return (
    <div className="admin-grid">
      <section className="bloque">
        <h2 className="bloque__titulo">
          Habitaciones <span className="bloque__cuenta">{habitaciones.length}</span>
          <Info texto="Solo se elimina una habitación que nunca tuvo reservas. Si tiene historial, envíela a mantenimiento. El tipo no se cambia con un huésped alojado." />
        </h2>
        <div className="tabla-envoltura">
          <table className="tabla tabla--habitaciones">
            <thead><tr><th>Número</th><th>Tipo</th><th>Precio</th><th>Estado</th><th>Reservas</th><th /></tr></thead>
            <tbody>
              {pisos.map((p) => {
                const delPiso = habitaciones.filter((h) => h.pisoId === p.id);
                return (
                  <Fragment key={p.id}>
                    <tr className="tabla__grupo"><td colSpan={6}>{p.descripcion}</td></tr>
                    {delPiso.length === 0 && <tr><td colSpan={6} className="tabla__vacia">Sin habitaciones</td></tr>}
                    {delPiso.map((h) => (
                      <tr key={h.id}>
                        <td><strong>{h.numero}</strong></td>
                        <td>
                          {editando && editando.id === h.id ? (
                            <select aria-label={`Tipo de la habitación ${h.numero}`} value={editando.tipoId}
                              onChange={(e) => setEditando({ ...editando, tipoId: e.target.value })}>
                              {tipos.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
                            </select>
                          ) : `${h.tipo} (${h.capacidad === 1 ? '1 persona' : `${h.capacidad} personas`})`}
                        </td>
                        <td>{dinero(h.precioBase)}</td>
                        <td><span className={`estado-hab ficha--${h.estadoFisico}`}>{ETIQUETAS[h.estadoFisico]}</span></td>
                        <td>{h.reservas}</td>
                        <td className="tabla__acciones">{acciones(h)}</td>
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="admin-columna">
        <section className="bloque">
          <h2 className="bloque__titulo">Nueva habitación</h2>
          <form className="formulario formulario--simple" onSubmit={crear}>
            <label className="campo"><span>Piso</span>
              <select value={form.pisoId} onChange={(e) => setForm({ ...form, pisoId: e.target.value })} required>
                <option value="">Elija un piso</option>
                {pisos.map((p) => <option key={p.id} value={p.id}>{p.descripcion} ({p.habitaciones} hab.)</option>)}
              </select>
            </label>
            <label className="campo"><span>Tipo</span>
              <select value={form.tipoId} onChange={(e) => setForm({ ...form, tipoId: e.target.value })} required>
                <option value="">Elija un tipo</option>
                {tipos.map((t) => (
                  <option key={t.id} value={t.id}>{t.nombre}, {t.capacidad === 1 ? '1 persona' : `${t.capacidad} personas`}, {dinero(t.precioBase)}</option>
                ))}
              </select>
            </label>
            {pisoElegido && (
              <p className="mensaje">
                {pisoElegido.siguiente
                  ? <>Se creará la habitación <strong>{pisoElegido.siguiente}</strong>.</>
                  : 'Este piso ya no tiene números libres.'}
              </p>
            )}
            {error && (
              <div className="mensaje mensaje--error" role="alert">
                <p>{error.error}</p>
                {error.detalles && error.detalles.length > 1 && <ul>{error.detalles.map((d) => <li key={d.campo}>{d.mensaje}</li>)}</ul>}
              </div>
            )}
            <div className="formulario__botones">
              <button type="submit" className="boton boton--principal" disabled={ocupado || (pisoElegido && !pisoElegido.siguiente)}>
                Crear habitación
              </button>
            </div>
          </form>
        </section>

        <section className="bloque">
          <h2 className="bloque__titulo">
            Pisos <span className="bloque__cuenta">{pisos.length}</span>
            <Info texto="El número del piso se asigna solo. Las habitaciones de cada piso se numeran piso + 01, 02, 03..." />
          </h2>
          {nuevoPiso ? (
            <div className="confirmar-piso">
              <p>Se agregará el piso <strong>{siguientePiso}</strong>.</p>
              <div className="formulario__botones">
                <button type="button" className="boton boton--suave" onClick={() => setNuevoPiso(false)}>Cancelar</button>
                <button type="button" className="boton boton--principal" onClick={agregarPiso} disabled={ocupado}>Agregar</button>
              </div>
            </div>
          ) : (
            <button type="button" className="boton boton--suave" onClick={() => setNuevoPiso(true)}>Agregar piso</button>
          )}
        </section>
      </div>
    </div>
  );
}
