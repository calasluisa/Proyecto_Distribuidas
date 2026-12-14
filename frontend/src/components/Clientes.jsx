import { useEffect, useState } from 'react';
import { api } from '../api';
import { ETIQUETAS_RESERVA, dinero, fechaCorta, numerosHabitaciones, esCedula, etiquetaCuenta } from '../utils';

const CAMPOS = { cedula: 'Cédula', nombre: 'Nombre', correo: 'Correo', telefono: 'Teléfono' };

//busqueda y edicion de clientes
export default function Clientes({ avisar, usuario, version }) {
  const [q, setQ] = useState('');
  const [lista, setLista] = useState([]);
  const [elegido, setElegido] = useState(null);
  const [form, setForm] = useState(null);
  const [motivo, setMotivo] = useState('');
  const [revisando, setRevisando] = useState(false);
  const [error, setError] = useState(null);
  const [recarga, setRecarga] = useState(0);
  const esAdmin = usuario.rol === 'admin';

  useEffect(() => {
    const t = setTimeout(() => {
      api(`/clientes${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`).then((r) => { if (r.ok) setLista(r.datos); });
    }, 250);
    return () => clearTimeout(t);
  }, [q, recarga, version]);

  async function abrir(id) {
    const r = await api(`/clientes/${id}`);
    if (!r.ok) return avisar(r.error, 'error');
    setElegido(r);
    cancelarEdicion();
  }

  function editar() {
    setForm({ cedula: elegido.cedula, nombre: elegido.nombre, correo: elegido.correo, telefono: elegido.telefono || '' });
    setMotivo('');
    setError(null);
    setRevisando(false);
  }

  function cancelarEdicion() {
    setForm(null);
    setMotivo('');
    setError(null);
    setRevisando(false);
  }

  const cambios = form ? Object.keys(CAMPOS).filter((c) => (form[c] || '').trim() !== (elegido[c] || '')) : [];
  const sensible = cambios.includes('cedula') || cambios.includes('nombre');

  //paso previo de confirmacion
  function revisar(e) {
    e.preventDefault();
    setError(null);
    if (cambios.length === 0) return setError({ error: 'No hay cambios para guardar.' });
    if (cambios.includes('cedula') && !esCedula(form.cedula.trim())) {
      return setError({ error: 'La cédula debe tener 10 dígitos.' });
    }
    if (sensible && motivo.trim().length < 10) {
      return setError({ error: 'Escribe el motivo del cambio (mínimo 10 caracteres).' });
    }
    setRevisando(true);
  }

  async function guardar() {
    const cuerpo = { ...form, motivo: motivo.trim() };
    Object.keys(CAMPOS).forEach((c) => { cuerpo[c] = (cuerpo[c] || '').trim(); });
    const r = await api(`/clientes/${elegido.id}`, { metodo: 'PUT', cuerpo });
    if (!r.ok) {
      setRevisando(false);
      return setError(r);
    }
    avisar(sensible && !esAdmin ? 'Cambio guardado y notificado al administrador.' : 'Datos del cliente actualizados.');
    setRecarga((n) => n + 1);
    abrir(elegido.id);
  }

  async function eliminar() {
    if (!esAdmin || elegido.reservas.length > 0) return;
    const cuenta = elegido.vinculado ? '\nTambién se eliminará su cuenta en línea.' : '';
    if (!window.confirm(`¿Eliminar definitivamente la ficha de ${elegido.nombre}?${cuenta}\nEsta acción no se puede deshacer.`)) return;
    const r = await api(`/clientes/${elegido.id}`, { metodo: 'DELETE' });
    if (!r.ok) return avisar(r.error, 'error');
    avisar(r.message || 'Cliente eliminado.');
    setElegido(null);
    cancelarEdicion();
    setRecarga((n) => n + 1);
  }

  const campo = (nombre) => (e) => setForm({ ...form, [nombre]: nombre === 'cedula' ? e.target.value.replace(/\D/g, '') : e.target.value });

  return (
    <div className="admin-grid clientes">
      <section className="bloque">
        <h2 className="bloque__titulo">Clientes <span className="bloque__cuenta">{lista.length}</span></h2>
        <label className="selector filtros-tabla">
          <span>Buscar</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cédula, nombre o correo" autoFocus />
        </label>
        <div className="tabla-envoltura">
          <table className="tabla">
            <thead><tr><th>Cédula</th><th>Nombre</th><th>Cuenta</th><th>Correo</th><th>Teléfono</th><th>Reservas</th></tr></thead>
            <tbody>
              {lista.map((c) => (
                <tr key={c.id} className={`tabla__fila-clic ${elegido && elegido.id === c.id ? 'tabla__elegida' : ''}`} onClick={() => abrir(c.id)}>
                  <td>{c.cedula}</td>
                  <td>{c.nombre}</td>
                  <td>{c.vinculado ? <span className="insignia insignia--en_curso">{etiquetaCuenta(c.cuenta)}</span> : <span className="tabla__nota">Sin cuenta</span>}</td>
                  <td>{c.correo}</td>
                  <td>{c.telefono || '-'}</td>
                  <td>{c.reservas}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {lista.length === 0 && <p className="bloque__vacio">No hay clientes con ese criterio.</p>}
        </div>
      </section>

      <section className="bloque">
        {!elegido && <p className="bloque__vacio">Elige un cliente para ver su historial o editar sus datos.</p>}

        {elegido && !form && (
          <>
            <h2 className="bloque__titulo">{elegido.nombre}</h2>
            <dl className="ficha-cliente">
              <dt>Cédula</dt><dd>{elegido.cedula}</dd>
              <dt>Correo</dt><dd>{elegido.correo}{elegido.vinculado && ` (cuenta en línea: ${elegido.cuenta === 'google' ? 'Google' : 'correo'})`}</dd>
              <dt>Teléfono</dt><dd>{elegido.telefono || '-'}</dd>
            </dl>
            <div className="formulario__botones">
              <button type="button" className="boton boton--suave" onClick={editar}>Editar datos</button>
              {esAdmin && <button type="button" className="boton boton--peligro"
                disabled={elegido.reservas.length > 0} onClick={eliminar}
                title={elegido.reservas.length > 0 ? 'No se elimina para conservar el historial de reservas.' : undefined}>
                Eliminar cliente
              </button>}
            </div>
            {esAdmin && elegido.reservas.length > 0 && <p className="mensaje">No se puede eliminar: este cliente tiene reservas en su historial.</p>}
            <h3 className="subtitulo">Historial de reservas</h3>
            {elegido.reservas.length === 0 ? <p className="bloque__vacio">Sin reservas.</p> : (
              <ul className="historial">
                {elegido.reservas.map((r) => (
                  <li key={r.id}>
                    <span>#{r.id} · hab. {numerosHabitaciones(r)} · {fechaCorta(r.fechaEntrada)} al {fechaCorta(r.fechaSalida)}</span>
                    <span>{dinero(r.total)} <span className={`insignia insignia--${r.estado}`}>{ETIQUETAS_RESERVA[r.estado]}</span></span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        {elegido && form && !revisando && (
          <form className="formulario formulario--simple" onSubmit={revisar}>
            <h2 className="bloque__titulo">Editar cliente</h2>
            <label className="campo"><span>Cédula</span>
              <input value={form.cedula} onChange={campo('cedula')} inputMode="numeric" maxLength={10} required /></label>
            <label className="campo"><span>Nombre completo</span>
              <input value={form.nombre} onChange={campo('nombre')} minLength={3} maxLength={100} required /></label>
            <label className="campo"><span>Correo</span>
              <input type="email" value={form.correo} onChange={campo('correo')} maxLength={100} required readOnly={elegido.vinculado} /></label>
            {elegido.vinculado && <p className="mensaje">El correo está vinculado a la cuenta en línea del cliente y no se puede cambiar.</p>}
            <label className="campo"><span>Teléfono</span>
              <input value={form.telefono} onChange={campo('telefono')} inputMode="tel" maxLength={15} /></label>
            {sensible && (
              <>
                {!esAdmin && (
                  <p className="mensaje mensaje--aviso" role="alert">
                    Estás cambiando la cédula o el nombre. Este cambio se notificará al administrador.
                  </p>
                )}
                <label className="campo"><span>Motivo del cambio (obligatorio)</span>
                  <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200}
                    placeholder="Ej.: error al digitar la cédula en recepción" required /></label>
              </>
            )}
            {error && <p className="mensaje mensaje--error" role="alert">{error.error}</p>}
            <div className="formulario__botones">
              <button type="button" className="boton boton--suave" onClick={cancelarEdicion}>Cancelar</button>
              <button type="submit" className="boton boton--principal">Revisar cambios</button>
            </div>
          </form>
        )}

        {elegido && form && revisando && (
          <div className="formulario formulario--simple">
            <h2 className="bloque__titulo">Confirmar cambios</h2>
            <table className="conflicto__tabla">
              <thead><tr><th /><th>Antes</th><th>Después</th></tr></thead>
              <tbody>
                {cambios.map((c) => (
                  <tr key={c} className="conflicto__distinto">
                    <th>{CAMPOS[c]}</th><td>{elegido[c] || '-'}</td><td>{form[c].trim() || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {sensible && <p className="mensaje">Motivo: {motivo.trim()}</p>}
            {sensible && !esAdmin && <p className="mensaje mensaje--aviso">Se notificará al administrador.</p>}
            <div className="formulario__botones">
              <button type="button" className="boton boton--suave" onClick={() => setRevisando(false)}>Volver</button>
              <button type="button" className="boton boton--principal" onClick={guardar}>Confirmar cambio</button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
