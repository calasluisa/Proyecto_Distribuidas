import { useEffect, useState } from 'react';
import { api } from '../../api';
import { ROLES, esContrasenaValida, fechaHora } from '../../utils';
import Info from '../Info';

const NUEVO = { nombre: '', correo: '', contrasena: '', rol: 'recepcionista' };

const ROLES_PERSONAL = { admin: ROLES.admin, recepcionista: ROLES.recepcionista };

//personal y clientes separados
export default function Usuarios({ avisar, usuario }) {
  const [vista, setVista] = useState('personal');
  return (
    <>
      <div className="segmentos segmentos--sub" role="tablist">
        <button type="button" role="tab" aria-selected={vista === 'personal'} aria-pressed={vista === 'personal'}
          onClick={() => setVista('personal')}>Personal</button>
        <button type="button" role="tab" aria-selected={vista === 'clientes'} aria-pressed={vista === 'clientes'}
          onClick={() => setVista('clientes')}>Cuentas de clientes</button>
      </div>
      {vista === 'personal' ? <Personal avisar={avisar} usuario={usuario} /> : <CuentasClientes avisar={avisar} />}
    </>
  );
}

//admin y recepcionistas
function Personal({ avisar, usuario }) {
  const [lista, setLista] = useState([]);
  const [form, setForm] = useState(NUEVO);
  const [editando, setEditando] = useState(null);
  const [error, setError] = useState(null);
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    api('/usuarios?tipo=personal').then((r) => { if (r.ok) setLista(r.datos); else setError({ error: r.error }); });
  }, [recarga]);

  const campo = (nombre) => (e) => setForm({ ...form, [nombre]: e.target.value });
  const recargar = () => setRecarga((n) => n + 1);

  function empezarEdicion(usuario) {
    setError(null);
    setEditando(usuario);
    setForm({ nombre: usuario.nombre, correo: usuario.correo, contrasena: '', rol: usuario.rol });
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
      setError({ error: 'La contraseña debe tener mínimo 8 caracteres con mayúscula, minúscula, número y símbolo.' });
      return;
    }
    let r;
    if (editando) {
      //contraseña vacia no cambia
      const cambios = { nombre: form.nombre, correo: form.correo, rol: form.rol };
      if (form.contrasena) cambios.contrasena = form.contrasena;
      r = await api(`/usuarios/${editando.id}`, { metodo: 'PUT', cuerpo: cambios });
    } else {
      r = await api('/usuarios', { metodo: 'POST', cuerpo: form });
    }
    if (!r.ok) return setError(r);
    avisar(editando ? `Datos de ${r.nombre} actualizados.` : `Usuario ${r.nombre} registrado.`);
    cancelarEdicion();
    recargar();
  }

  async function cambiarActivo(usuario) {
    const r = await api(`/usuarios/${usuario.id}`, { metodo: 'PUT', cuerpo: { activo: !usuario.activo } });
    avisar(r.ok ? `${usuario.nombre} ${usuario.activo ? 'desactivado' : 'activado'}.` : r.error, r.ok ? 'ok' : 'error');
    if (r.ok) recargar();
  }

  async function eliminar(usuario) {
    if (!window.confirm(`¿Eliminar definitivamente a ${usuario.nombre}?\n\nSus reservas se conservan, pero ya no podrá iniciar sesión. Esta acción no se puede deshacer.`)) return;
    const r = await api(`/usuarios/${usuario.id}`, { metodo: 'DELETE' });
    avisar(r.ok ? r.message : r.error, r.ok ? 'ok' : 'error');
    if (r.ok) {
      if (editando && editando.id === usuario.id) cancelarEdicion();
      recargar();
    }
  }

  return (
    <div className="admin-grid">
      <section className="bloque">
        <h2 className="bloque__titulo">
          Personal <span className="bloque__cuenta">{lista.length}</span>
          <Info texto="Administradores y recepcionistas. Entran por el acceso del personal, solo con correo y contraseña. Las cuentas de administrador no se pueden eliminar; debe quedar al menos una activa." />
        </h2>
        <div className="tabla-envoltura">
          <table className="tabla">
            <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th><th>Desde</th><th /></tr></thead>
            <tbody>
              {lista.map((cuenta) => {
                const soyYo = cuenta.id === usuario.id;
                return (
                  <tr key={cuenta.id} className={cuenta.activo ? '' : 'tabla__inactivo'}>
                    <td>{cuenta.nombre}{soyYo && <em> (tú)</em>}</td>
                    <td>{cuenta.correo}</td>
                    <td>{ROLES[cuenta.rol]}</td>
                    <td><span className={`insignia ${cuenta.activo ? 'insignia--en_curso' : 'insignia--cancelada'}`}>{cuenta.activo ? 'Activo' : 'Inactivo'}</span></td>
                    <td>{fechaHora(cuenta.creadoEn).slice(0, 10)}</td>
                    <td className="tabla__acciones">
                      <button type="button" className="boton boton--texto" onClick={() => empezarEdicion(cuenta)}>Editar</button>
                      {!soyYo && (
                        <>
                          <button type="button" className="boton boton--texto" onClick={() => cambiarActivo(cuenta)}>
                            {cuenta.activo ? 'Desactivar' : 'Activar'}
                          </button>
                          {cuenta.rol !== 'admin' && <button type="button" className="boton boton--texto boton--peligro" onClick={() => eliminar(cuenta)}>Eliminar</button>}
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
        <h2 className="bloque__titulo">{editando ? `Editar a ${editando.nombre}` : 'Nuevo miembro del personal'}</h2>
        <form className="formulario formulario--simple" onSubmit={guardar}>
          <label className="campo"><span>Nombre</span><input value={form.nombre} onChange={campo('nombre')} minLength={3} maxLength={100} required /></label>
          <label className="campo"><span>Correo</span><input type="email" value={form.correo} onChange={campo('correo')} maxLength={100} required /></label>
          <label className="campo">
            <span>{editando ? 'Nueva contraseña (opcional)' : 'Contraseña inicial'}</span>
            <input type="password" value={form.contrasena} onChange={campo('contrasena')}
              minLength={8} maxLength={72} autoComplete="new-password" required={!editando} />
          </label>
          <label className="campo"><span>Rol</span>
            <select value={form.rol} onChange={campo('rol')} disabled={editando && editando.id === usuario.id}>
              {Object.entries(ROLES_PERSONAL).map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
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

//solo consulta y acceso
function CuentasClientes({ avisar }) {
  const [lista, setLista] = useState([]);
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    api('/usuarios?tipo=clientes').then((r) => { if (r.ok) setLista(r.datos); else setError(r.error); });
  }, [recarga]);

  const recargar = () => setRecarga((n) => n + 1);
  const texto = q.trim().toLowerCase();
  const visibles = texto
    ? lista.filter((c) => c.nombre.toLowerCase().includes(texto) || c.correo.includes(texto) || (c.cedula || '').includes(texto))
    : lista;

  async function cambiarActivo(cuenta) {
    const r = await api(`/usuarios/${cuenta.id}`, { metodo: 'PUT', cuerpo: { activo: !cuenta.activo } });
    avisar(r.ok ? `Cuenta de ${cuenta.nombre} ${cuenta.activo ? 'desactivada' : 'activada'}.` : r.error, r.ok ? 'ok' : 'error');
    if (r.ok) recargar();
  }

  async function eliminar(cuenta) {
    if (!window.confirm(`¿Eliminar la cuenta de ${cuenta.nombre}?\n\nSus reservas y su ficha de cliente se conservan; solo pierde el acceso en línea.`)) return;
    const r = await api(`/usuarios/${cuenta.id}`, { metodo: 'DELETE' });
    avisar(r.ok ? r.message : r.error, r.ok ? 'ok' : 'error');
    if (r.ok) recargar();
  }

  return (
    <section className="bloque">
      <h2 className="bloque__titulo">
        Cuentas de clientes <span className="bloque__cuenta">{lista.length}</span>
        <Info texto="Los clientes crean su cuenta solos, con correo o con Google. Aquí solo se activan, desactivan o eliminan; sus datos se corrigen en la sección Clientes." />
      </h2>
      <label className="campo campo--buscar">
        <span>Buscar</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, correo o cédula" />
      </label>
      {error && <p className="mensaje mensaje--error" role="alert">{error}</p>}
      <div className="tabla-envoltura">
        <table className="tabla">
          <thead><tr><th>Nombre</th><th>Correo</th><th>Registro</th><th>Perfil</th><th>Estado</th><th>Desde</th><th /></tr></thead>
          <tbody>
            {visibles.length === 0 && <tr><td colSpan={7} className="tabla__vacia">Sin cuentas de clientes</td></tr>}
            {visibles.map((c) => (
              <tr key={c.id} className={c.activo ? '' : 'tabla__inactivo'}>
                <td>{c.nombre}</td>
                <td>{c.correo}</td>
                <td>
                  {c.creadoConGoogle ? 'Google' : 'Correo'}
                  {!c.creadoConGoogle && c.usaGoogle && <span className="tabla__nota"> (luego Google)</span>}
                  {c.creadoConGoogle && c.contrasenaConfigurada && <span className="tabla__nota"> (con contraseña)</span>}
                </td>
                <td>{c.cedula ? `Cédula ${c.cedula}` : <span className="tabla__nota">Sin reservas aún</span>}</td>
                <td><span className={`insignia ${c.activo ? 'insignia--en_curso' : 'insignia--cancelada'}`}>{c.activo ? 'Activa' : 'Inactiva'}</span></td>
                <td>{fechaHora(c.creadoEn).slice(0, 10)}</td>
                <td className="tabla__acciones">
                  <button type="button" className="boton boton--texto" onClick={() => cambiarActivo(c)}>{c.activo ? 'Desactivar' : 'Activar'}</button>
                  <button type="button" className="boton boton--texto boton--peligro" onClick={() => eliminar(c)}>Eliminar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
