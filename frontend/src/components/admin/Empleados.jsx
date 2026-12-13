import { useEffect, useState } from 'react';
import { api } from '../../api';
import { ROLES, esContrasenaValida, fechaHora } from '../../utils';
import Info from '../Info';

const NUEVO = { nombre: '', correo: '', contrasena: '', rol: 'recepcionista' };

//gestion de empleados
export default function Empleados({ avisar, usuario }) {
  const [lista, setLista] = useState([]);
  const [form, setForm] = useState(NUEVO);
  const [editando, setEditando] = useState(null);
  const [error, setError] = useState(null);
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    api('/empleados').then((r) => { if (r.ok) setLista(r.datos); else setError({ error: r.error }); });
  }, [recarga]);

  const campo = (nombre) => (e) => setForm({ ...form, [nombre]: e.target.value });
  const recargar = () => setRecarga((n) => n + 1);

  function empezarEdicion(emp) {
    setError(null);
    setEditando(emp);
    setForm({ nombre: emp.nombre, correo: emp.correo, contrasena: '', rol: emp.rol });
  }

  function cancelarEdicion() {
    setError(null);
    setEditando(null);
    setForm(NUEVO);
  }

  async function guardar(e) {
    e.preventDefault();
    setError(null);
    if ((!editando || form.contrasena) && !esContrasenaValida(form.contrasena)) {
      setError({ error: 'La contraseña debe tener exactamente 8 caracteres con mayúscula, minúscula, número y símbolo.' });
      return;
    }
    let r;
    if (editando) {
      //contraseña vacia no cambia
      const cambios = { nombre: form.nombre, correo: form.correo, rol: form.rol };
      if (form.contrasena) cambios.contrasena = form.contrasena;
      r = await api(`/empleados/${editando.id}`, { metodo: 'PUT', cuerpo: cambios });
    } else {
      r = await api('/empleados', { metodo: 'POST', cuerpo: form });
    }
    if (!r.ok) return setError(r);
    avisar(editando ? `Datos de ${r.nombre} actualizados.` : `Empleado ${r.nombre} registrado.`);
    cancelarEdicion();
    recargar();
  }

  async function cambiarActivo(emp) {
    const r = await api(`/empleados/${emp.id}`, { metodo: 'PUT', cuerpo: { activo: !emp.activo } });
    avisar(r.ok ? `${emp.nombre} ${emp.activo ? 'desactivado' : 'activado'}.` : r.error, r.ok ? 'ok' : 'error');
    if (r.ok) recargar();
  }

  async function eliminar(emp) {
    if (!window.confirm(`¿Eliminar definitivamente a ${emp.nombre}?\n\nSus reservas se conservan, pero ya no podrá iniciar sesión. Esta acción no se puede deshacer.`)) return;
    const r = await api(`/empleados/${emp.id}`, { metodo: 'DELETE' });
    avisar(r.ok ? r.message : r.error, r.ok ? 'ok' : 'error');
    if (r.ok) {
      if (editando && editando.id === emp.id) cancelarEdicion();
      recargar();
    }
  }

  return (
    <div className="admin-grid">
      <section className="bloque">
        <h2 className="bloque__titulo">
          Empleados <span className="bloque__cuenta">{lista.length}</span>
          <Info texto="Desactivar bloquea el acceso y se puede revertir. Eliminar borra la cuenta para siempre; sus reservas quedan registradas con su nombre." />
        </h2>
        <div className="tabla-envoltura">
          <table className="tabla">
            <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th><th>Desde</th><th /></tr></thead>
            <tbody>
              {lista.map((emp) => {
                const soyYo = emp.id === usuario.id;
                return (
                  <tr key={emp.id} className={emp.activo ? '' : 'tabla__inactivo'}>
                    <td>{emp.nombre}{soyYo && <em> (tú)</em>}</td>
                    <td>{emp.correo}</td>
                    <td>{ROLES[emp.rol]}</td>
                    <td><span className={`insignia ${emp.activo ? 'insignia--en_curso' : 'insignia--cancelada'}`}>{emp.activo ? 'Activo' : 'Inactivo'}</span></td>
                    <td>{fechaHora(emp.creadoEn).slice(0, 10)}</td>
                    <td className="tabla__acciones">
                      <button type="button" className="boton boton--texto" onClick={() => empezarEdicion(emp)}>Editar</button>
                      {!soyYo && (
                        <>
                          <button type="button" className="boton boton--texto" onClick={() => cambiarActivo(emp)}>
                            {emp.activo ? 'Desactivar' : 'Activar'}
                          </button>
                          <button type="button" className="boton boton--texto boton--peligro" onClick={() => eliminar(emp)}>Eliminar</button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bloque">
        <h2 className="bloque__titulo">{editando ? `Editar a ${editando.nombre}` : 'Nuevo empleado'}</h2>
        <form className="formulario formulario--simple" onSubmit={guardar}>
          <label className="campo"><span>Nombre</span><input value={form.nombre} onChange={campo('nombre')} minLength={3} maxLength={100} required /></label>
          <label className="campo"><span>Correo</span><input type="email" value={form.correo} onChange={campo('correo')} maxLength={100} required /></label>
          <label className="campo">
            <span>{editando ? 'Nueva contraseña (opcional)' : 'Contraseña inicial'}</span>
            <input type="password" value={form.contrasena} onChange={campo('contrasena')}
              minLength={8} maxLength={8} autoComplete="new-password" required={!editando} />
          </label>
          <label className="campo"><span>Rol</span>
            <select value={form.rol} onChange={campo('rol')} disabled={editando && editando.id === usuario.id}>
              {Object.entries(ROLES).map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
            </select>
          </label>
          {error && (
            <div className="mensaje mensaje--error" role="alert">
              <p>{error.error}</p>
              {error.detalles && error.detalles.length > 1 && <ul>{error.detalles.map((d) => <li key={d.campo}>{d.mensaje}</li>)}</ul>}
            </div>
          )}
          <div className="formulario__botones">
            {editando && <button type="button" className="boton boton--suave" onClick={cancelarEdicion}>Cancelar</button>}
            <button type="submit" className="boton boton--principal">{editando ? 'Guardar cambios' : 'Registrar'}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
