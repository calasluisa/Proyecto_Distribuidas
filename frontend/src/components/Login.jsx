import { useState } from 'react';
import { api } from '../api';

//inicio de sesion
export default function Login({ alEntrar, aviso, volver, oauthProcesando = false }) {
  const [correo, setCorreo] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(e) {
    e.preventDefault();
    setError('');
    setEnviando(true);
    const r = await api('/auth/login', { metodo: 'POST', cuerpo: { correo: correo.trim(), contrasena } });
    setEnviando(false);
    if (r.ok) alEntrar({ token: r.token, usuario: r.usuario });
    else setError(r.error);
  }

  return (
    <main className="login">
      <form className="login__ficha" onSubmit={enviar}>
        <h1 className="login__marca">HotelSync</h1>
        <p>Ingresa con correo y contraseña o continúa con Google. Desde tu panel puedes configurar una contraseña local.</p>
        {aviso && <p className="mensaje mensaje--aviso" role="status">{aviso}</p>}
        <label className="campo">
          <span>Correo</span>
          <input type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} autoComplete="username" autoFocus required />
        </label>
        <label className="campo">
          <span>Contraseña</span>
          <input type="password" value={contrasena} onChange={(e) => setContrasena(e.target.value)} autoComplete="current-password" required />
        </label>
        {error && <p className="mensaje mensaje--error" role="alert">{error}</p>}
        <button type="submit" className="boton boton--principal" disabled={enviando || !correo || !contrasena}>
          {enviando ? 'Verificando…' : 'Entrar al panel'}
        </button>
        <div className="login__separador">o</div>
        <a className="boton boton--google" href="/api/auth/google" aria-disabled={oauthProcesando}>
          <span className="login__google-logo" aria-hidden="true">G</span>
          {oauthProcesando ? 'Verificando cuenta de Google…' : 'Continuar con Google'}
        </a>
        <button type="button" className="boton boton--texto" onClick={volver}>Volver al inicio</button>
      </form>
    </main>
  );
}
