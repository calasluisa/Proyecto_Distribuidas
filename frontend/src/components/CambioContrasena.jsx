import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { esContrasenaValida } from '../utils';

export default function CambioContrasena({ usuario, onCerrar, onCompletar, obligatoria = false, aviso = '' }) {
  const dialogo = useRef(null);
  const [contrasenaActual, setContrasenaActual] = useState('');
  const [contrasenaNueva, setContrasenaNueva] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [enviando, setEnviando] = useState(false);
  const usaGoogle = usuario.metodoAutenticacion === 'google'
    || (usuario.rol === 'cliente' && usuario.contrasenaConfigurada !== true);

  useEffect(() => {
    if (!dialogo.current.open) dialogo.current.showModal();
  }, []);

  async function guardar(e) {
    e.preventDefault();
    setError('');
    setMensaje('');
    if (contrasenaNueva !== confirmacion) {
      setError('La confirmación no coincide.');
      return;
    }
    if (!esContrasenaValida(contrasenaNueva)) {
      setError('La contraseña debe tener mínimo 8 caracteres con mayúscula, minúscula, número y símbolo.');
      return;
    }

    setEnviando(true);
    const r = await api('/auth/contrasena', {
      metodo: 'PUT',
      cuerpo: {
        ...(usaGoogle ? {} : { contrasenaActual }),
        contrasenaNueva,
      },
    });
    setEnviando(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }

    if (onCompletar) {
      onCompletar({ token: r.token, usuario: r.usuario });
      return;
    }
    setContrasenaActual('');
    setContrasenaNueva('');
    setConfirmacion('');
    setMensaje(r.message);
  }

  return (
    <dialog ref={dialogo} className="modal modal--contrasena" onClose={onCerrar}
      onCancel={(e) => { if (obligatoria) e.preventDefault(); }}
      onClick={(e) => { if (!obligatoria && e.target === dialogo.current) dialogo.current.close(); }}
      aria-labelledby="titulo-cambio-contrasena">
      <div className="modal__cabecera modal__cabecera--disponible">
        <div>
          <h2 id="titulo-cambio-contrasena">Configurar contraseña</h2>
          <p>Luego podrás iniciar sesión con tu correo y esta contraseña.</p>
        </div>
      </div>
      <div className="modal__cuerpo">
        {aviso && <p className="mensaje mensaje--aviso" role="status">{aviso}</p>}
        <p className="formulario__tiempo">
          {usaGoogle
            ? 'Tu sesión está verificada por Google; no necesitas conocer la contraseña aleatoria inicial.'
            : 'Confirma tu contraseña actual para guardar una nueva.'}
        </p>
        <form className="formulario formulario--simple" onSubmit={guardar}>
          {!usaGoogle && (
            <label className="campo">
              <span>Contraseña actual</span>
              <input type="password" autoComplete="current-password" value={contrasenaActual}
                onChange={(e) => setContrasenaActual(e.target.value)} required />
            </label>
          )}
          <label className="campo">
            <span>Nueva contraseña</span>
            <input type="password" autoComplete="new-password" value={contrasenaNueva}
              onChange={(e) => setContrasenaNueva(e.target.value)} minLength={8} maxLength={72} required />
          </label>
          <label className="campo">
            <span>Repite la nueva contraseña</span>
            <input type="password" autoComplete="new-password" value={confirmacion}
              onChange={(e) => setConfirmacion(e.target.value)} minLength={8} maxLength={72} required />
          </label>
          <p className="mensaje">Usa mínimo 8 caracteres, con mayúscula, minúscula, número y símbolo.</p>
          {error && <p className="mensaje mensaje--error" role="alert">{error}</p>}
          {mensaje && <p className="mensaje mensaje--aviso" role="status">{mensaje}</p>}
          <div className="formulario__botones">
            {!obligatoria && <button type="button" className="boton boton--suave" onClick={() => dialogo.current.close()}>Cerrar</button>}
            <button type="submit" className="boton boton--principal" disabled={enviando}>
              {enviando ? 'Guardando…' : 'Guardar contraseña'}
            </button>
          </div>
        </form>
      </div>
      {!obligatoria && (
        <button type="button" className="modal__cerrar boton boton--texto" onClick={() => dialogo.current.close()}>Cerrar ventana</button>
      )}
    </dialog>
  );
}
