import { useState } from 'react';
import { api } from '../api';
import { esContrasenaValida } from '../utils';

const VACIO = { nombre: '', correo: '', contrasena: '', confirmacion: '' };

//acceso de clientes o personal
export default function Login({ acceso = 'cliente', alEntrar, aviso, volver, cambiarAcceso, oauthProcesando = false }) {
  const [modo, setModo] = useState('entrar');
  const [form, setForm] = useState(VACIO);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const esCliente = acceso === 'cliente';
  const registro = esCliente && modo === 'registro';

  const campo = (nombre) => (e) => setForm({ ...form, [nombre]: e.target.value });

  function cambiarModo(nuevo) {
    setModo(nuevo);
    setError('');
    setForm({ ...VACIO, correo: form.correo });
  }

  async function enviar(e) {
    e.preventDefault();
    setError('');
    if (registro) {
      if (form.contrasena !== form.confirmacion) return setError('La confirmación no coincide.');
      if (!esContrasenaValida(form.contrasena)) {
        return setError('La contraseña debe tener mínimo 8 caracteres con mayúscula, minúscula, número y símbolo.');
      }
    }
    setEnviando(true);
    const r = registro
      ? await api('/auth/registro', { metodo: 'POST', cuerpo: { nombre: form.nombre.trim(), correo: form.correo.trim(), contrasena: form.contrasena } })
      : await api('/auth/login', { metodo: 'POST', cuerpo: { correo: form.correo.trim(), contrasena: form.contrasena, acceso } });
    setEnviando(false);
    if (r.ok) alEntrar({ token: r.token, usuario: r.usuario });
    else setError(r.detalles && r.detalles.length ? r.detalles.map((d) => d.mensaje).join(' ') : r.error);
  }

  let titulo = 'Acceso del personal';
  let texto = 'Recepcionistas y administradores. La cuenta la crea el administrador.';
  if (esCliente) {
    titulo = registro ? 'Crear cuenta' : 'Acceso de clientes';
    texto = registro
      ? 'Crea tu cuenta para reservar en línea. Tu cédula se pide en tu primera reserva.'
      : 'Ingresa con tu correo y contraseña o continúa con Google.';
  }

  return (
    <main className="login">
      <form className="login__ficha" onSubmit={enviar}>
        <h1 className="login__marca">HotelSync</h1>
        <h2 className="login__titulo">{titulo}</h2>
        <p>{texto}</p>
        {aviso && <p className="mensaje mensaje--aviso" role="status">{aviso}</p>}
        {registro && (
          <label className="campo">
            <span>Nombre</span>
            <input value={form.nombre} onChange={campo('nombre')} minLength={3} maxLength={100} autoComplete="name" autoFocus required />
          </label>
        )}
        <label className="campo">
          <span>Correo</span>
          <input type="email" value={form.correo} onChange={campo('correo')} maxLength={100} autoComplete="username" autoFocus={!registro} required />
        </label>
        <label className="campo">
          <span>Contraseña</span>
          <input type="password" value={form.contrasena} onChange={campo('contrasena')} maxLength={72}
            autoComplete={registro ? 'new-password' : 'current-password'} required />
        </label>
        {registro && (
          <label className="campo">
            <span>Confirmar contraseña</span>
            <input type="password" value={form.confirmacion} onChange={campo('confirmacion')} maxLength={72} autoComplete="new-password" required />
          </label>
        )}
        {error && <p className="mensaje mensaje--error" role="alert">{error}</p>}
        <button type="submit" className="boton boton--principal" disabled={enviando || !form.correo || !form.contrasena}>
          {enviando ? 'Verificando…' : (registro ? 'Crear cuenta' : 'Entrar')}
        </button>

        {esCliente && (
          <>
            <div className="login__separador">o</div>
            <a className="boton boton--google" href="/api/auth/google" aria-disabled={oauthProcesando}>
              <span className="login__google-logo" aria-hidden="true">G</span>
              {oauthProcesando ? 'Verificando cuenta de Google…' : 'Continuar con Google'}
            </a>
            <p className="login__cambio">
              {registro ? '¿Ya tienes cuenta? ' : '¿No tienes cuenta? '}
              <button type="button" className="boton boton--texto" onClick={() => cambiarModo(registro ? 'entrar' : 'registro')}>
                {registro ? 'Inicia sesión' : 'Crear cuenta'}
              </button>
            </p>
          </>
        )}

        <div className="login__pie">
          <button type="button" className="boton boton--texto" onClick={volver}>Volver al inicio</button>
          <button type="button" className="boton boton--texto" onClick={() => cambiarAcceso(esCliente ? 'personal' : 'cliente')}>
            {esCliente ? 'Soy del personal del hotel' : 'Soy cliente'}
          </button>
        </div>
      </form>
    </main>
  );
}
