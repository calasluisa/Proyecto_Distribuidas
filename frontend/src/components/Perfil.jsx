import { useEffect, useRef, useState } from 'react';
import { api } from '../api';

//perfil del cliente
export default function Perfil({ usuario, onCerrar }) {
  const dialogo = useRef(null);
  const [perfil, setPerfil] = useState(undefined);
  const [telefono, setTelefono] = useState('');
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!dialogo.current.open) dialogo.current.showModal();
    api('/perfil').then((r) => {
      const p = r.ok ? r.perfil : null;
      setPerfil(p);
      setTelefono(p ? p.telefono || '' : '');
    });
  }, []);

  async function guardar(e) {
    e.preventDefault();
    setError('');
    setMensaje('');
    setEnviando(true);
    const r = await api('/perfil', { metodo: 'PUT', cuerpo: { telefono: telefono.trim() } });
    setEnviando(false);
    if (!r.ok) return setError(r.error);
    setPerfil(r.perfil);
    setMensaje('Teléfono actualizado.');
  }

  return (
    <dialog ref={dialogo} className="modal" onClose={onCerrar}
      onClick={(e) => { if (e.target === dialogo.current) dialogo.current.close(); }} aria-labelledby="titulo-perfil">
      <div className="modal__cabecera modal__cabecera--disponible">
        <div>
          <h2 id="titulo-perfil">Mi perfil</h2>
          <p>{usuario.correo}</p>
        </div>
      </div>
      <div className="modal__cuerpo">
        {perfil === undefined && <p className="cargando">Cargando…</p>}
        {perfil === null && (
          <p className="mensaje">Aún no tienes perfil. Se crea con tu primera reserva, con tu cédula y tu nombre.</p>
        )}
        {perfil && (
          <form className="formulario formulario--simple" onSubmit={guardar}>
            <label className="campo"><span>Cédula</span><input value={perfil.cedula} readOnly /></label>
            <label className="campo"><span>Nombre</span><input value={perfil.nombre} readOnly /></label>
            <label className="campo"><span>Teléfono</span>
              <input value={telefono} onChange={(e) => setTelefono(e.target.value)} inputMode="tel"
                pattern="\d{7,15}" title="Usa de 7 a 15 dígitos" maxLength={15} /></label>
            <p className="mensaje">La cédula y el nombre no se pueden cambiar. Para corregirlos acércate a recepción.</p>
            {error && <p className="mensaje mensaje--error" role="alert">{error}</p>}
            {mensaje && <p className="mensaje mensaje--aviso" role="status">{mensaje}</p>}
            <div className="formulario__botones">
              <button type="submit" className="boton boton--principal" disabled={enviando || telefono === (perfil.telefono || '')}>
                {enviando ? 'Guardando…' : 'Guardar teléfono'}
              </button>
            </div>
          </form>
        )}
      </div>
      <button type="button" className="modal__cerrar boton boton--texto" onClick={() => dialogo.current.close()}>Cerrar</button>
    </dialog>
  );
}
