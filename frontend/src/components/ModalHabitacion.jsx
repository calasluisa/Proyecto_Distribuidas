import { useEffect, useRef, useState } from 'react';
import { ETIQUETAS, ETIQUETAS_RESERVA, dinero, fechaCorta, noches, sumarDias, incluyeHabitacion, esCedulaEcuador } from '../utils';
import Factura from './Factura';

const ACCIONES_POR_ESTADO = {
  reservada: [{ accion: 'checkin', texto: 'Hacer check-in', principal: true }],
  ocupada: [{ accion: 'checkout', texto: 'Hacer check-out', principal: true }],
  limpieza: [
    { accion: 'limpieza-terminada', texto: 'Marcar como limpia', principal: true },
    { accion: 'mantenimiento-on', texto: 'Enviar a mantenimiento' },
  ],
  disponible: [{ accion: 'mantenimiento-on', texto: 'Enviar a mantenimiento' }],
  mantenimiento: [{ accion: 'mantenimiento-off', texto: 'Terminar mantenimiento', principal: true }],
};

const FORM_VACIO = (hoy, usuario) => ({
  cedula: '', nombre: usuario?.nombre || '', correo: usuario?.correo || '',
  telefono: '', entrada: hoy, salida: sumarDias(hoy, 1),
});

//pasos: info, form, factura, recibo
export default function ModalHabitacion({ habitacion: h, reservas, bloqueo, miSocketId, hoy, acciones, avisar, onCerrar, esCliente, usuario }) {
  const dialogo = useRef(null);
  const confirmando = useRef(false);
  const [paso, setPaso] = useState('info');
  const [error, setError] = useState('');
  const [detalles, setDetalles] = useState([]);
  const [ocupado, setOcupado] = useState(false);
  const [ahora, setAhora] = useState(Date.now());
  const [form, setForm] = useState(() => FORM_VACIO(hoy, usuario));
  const [clienteConocido, setClienteConocido] = useState(false);
  const [recibo, setRecibo] = useState(null);

  const esMio = !!bloqueo && bloqueo.socketId === miSocketId;
  const bloqueadaPorOtro = !!bloqueo && !esMio;
  const reservando = paso === 'form' || paso === 'factura';

  useEffect(() => { dialogo.current.showModal(); }, []);

  //cuenta regresiva
  useEffect(() => {
    if (!reservando) return undefined;
    const t = setInterval(() => setAhora(Date.now()), 500);
    return () => clearInterval(t);
  }, [reservando]);

  //apartado vencido
  useEffect(() => {
    if (reservando && !esMio && !confirmando.current) {
      setPaso('info');
      setError('Se agotó el tiempo de bloqueo. Vuelve a reservar la habitación para continuar.');
    }
  }, [reservando, esMio]);

  function mostrarError(r) {
    setError(r.error);
    setDetalles(r.detalles || []);
  }

  function limpiarError() {
    setError('');
    setDetalles([]);
  }

  function cerrar() {
    if (esMio && reservando) acciones.desbloquear(h.id);
    onCerrar();
  }

  async function abrirFormulario() {
    limpiarError();
    setOcupado(true);
    const r = await acciones.bloquear(h.id);
    setOcupado(false);
    if (r.ok) { setAhora(Date.now()); setForm(FORM_VACIO(hoy, usuario)); setClienteConocido(false); setPaso('form'); }
    else mostrarError(r);
  }

  async function volverAlDetalle() {
    await acciones.desbloquear(h.id);
    limpiarError();
    setPaso('info');
  }

  async function cambiarEstado(accion) {
    limpiarError();
    setOcupado(true);
    const r = await acciones.cambiarEstado(h.id, accion);
    setOcupado(false);
    if (r.ok) avisar(r.message);
    else mostrarError(r);
  }

  async function cancelar(r) {
    if (!window.confirm(`¿Cancelar la reserva #${r.id} de ${r.cliente}?`)) return;
    const res = await acciones.cancelarReserva(r.id);
    if (res.ok) avisar(`Reserva #${r.id} cancelada.`);
    else mostrarError(res);
  }

  //autocompletar cliente
  async function alSalirDeCedula() {
    if (esCliente || !esCedulaEcuador(form.cedula)) return;
    const c = await acciones.buscarCliente(form.cedula);
    setClienteConocido(!!c);
    if (c) setForm((f) => ({ ...f, nombre: f.nombre || c.nombre, correo: f.correo || c.correo, telefono: f.telefono || c.telefono }));
  }

  function revisar(e) {
    e.preventDefault();
    limpiarError();
    if (!esCedulaEcuador(form.cedula)) {
      setError('Ingrese una cédula ecuatoriana válida (provincia y dígito verificador correctos).');
      return;
    }
    setPaso('factura');
  }

  async function confirmar() {
    limpiarError();
    setOcupado(true);
    confirmando.current = true;
    const r = await acciones.crearReserva({
      habitacionIds: [h.id], fechaEntrada: form.entrada, fechaSalida: form.salida,
      cliente: { cedula: form.cedula.trim(), nombre: form.nombre.trim(), correo: form.correo.trim(), telefono: form.telefono.trim() },
    });
    setOcupado(false);
    if (r.ok) {
      setRecibo(r.reserva);
      setPaso('recibo');
      avisar(`Reserva #${r.reserva.id} creada para la habitación ${h.numero}.`);
    } else {
      confirmando.current = false;
      mostrarError(r);
      setPaso(esMio ? 'form' : 'info');
    }
  }

  const campo = (nombre) => (e) => {
    setForm({ ...form, [nombre]: e.target.value });
    if (nombre === 'cedula') setError('');
  };
  const cantNoches = form.salida > form.entrada ? noches(form.entrada, form.salida) : 0;
  const segundos = bloqueo ? Math.max(0, Math.ceil((bloqueo.expiraEn - ahora) / 1000)) : 0;
  const delaHabitacion = reservas.filter((r) => incluyeHabitacion(r, h.id));

  return (
    <dialog ref={dialogo} className="modal" onClose={cerrar}
      onClick={(e) => { if (e.target === dialogo.current) dialogo.current.close(); }}
      aria-labelledby="titulo-modal">
      <div className={`modal__cabecera modal__cabecera--${paso === 'recibo' ? 'disponible' : h.estado}`}>
        <div>
          <h2 id="titulo-modal">
            {paso === 'factura' && 'Revisar y confirmar'}
            {paso === 'recibo' && `Reserva #${recibo.id} confirmada`}
            {(paso === 'info' || paso === 'form') && <><span className="modal__numero">{h.numero}</span> {h.tipo}</>}
          </h2>
          <p>Habitación {h.numero} · Piso {h.piso}, {h.capacidad === 1 ? '1 persona' : `${h.capacidad} personas`}, {dinero(h.precioBase)} por noche</p>
        </div>
        {(paso === 'info' || paso === 'form') && <span className="modal__estado">{ETIQUETAS[h.estado]}</span>}
      </div>

      <div className="modal__cuerpo">
        {reservando && (
          <p className="formulario__tiempo" role="timer">Habitación apartada para ti: <strong>{segundos} s</strong></p>
        )}

        {paso === 'info' && (
          <>
            <p className="modal__servicios">{h.servicios}</p>
            {!esCliente && h.reservaActual && (
              <p className="modal__actual">
                {h.reservaActual.estado === 'en_curso' ? 'Alojado:' : 'Llega hoy:'} <strong>{h.reservaActual.cliente}</strong>
                , del {fechaCorta(h.reservaActual.fechaEntrada)} al {fechaCorta(h.reservaActual.fechaSalida)}
              </p>
            )}
            {!esCliente && <div className="modal__acciones">
              {(ACCIONES_POR_ESTADO[h.estado] || []).map((a) => (
                <button key={a.accion} type="button" disabled={ocupado}
                  className={`boton ${a.principal ? 'boton--principal' : 'boton--suave'}`} onClick={() => cambiarEstado(a.accion)}>
                  {a.texto}
                </button>
              ))}
            </div>}

            {!esCliente && delaHabitacion.length > 0 && (
              <div className="modal__reservas">
                <h3>Reservas de esta habitación</h3>
                <ul>
                  {delaHabitacion.map((r) => (
                    <li key={r.id}>
                      <span>
                        <strong>{r.cliente}</strong>, del {fechaCorta(r.fechaEntrada)} al {fechaCorta(r.fechaSalida)}
                        <span className={`insignia insignia--${r.estado}`}>{ETIQUETAS_RESERVA[r.estado]}</span>
                      </span>
                      {r.estado === 'activa' && (
                        <button type="button" className="boton boton--texto boton--peligro" disabled={ocupado} onClick={() => cancelar(r)}>Cancelar</button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="modal__nueva">
              <button type="button" className="boton boton--laton" onClick={abrirFormulario}
                disabled={ocupado || bloqueadaPorOtro || h.estado === 'mantenimiento'}>
                Reservar esta habitación
              </button>
              {bloqueadaPorOtro && <p className="mensaje">{bloqueo.usuario} está reservando esta habitación en este momento.</p>}
              {h.estado === 'mantenimiento' && <p className="mensaje">No se puede reservar mientras esté en mantenimiento.</p>}
            </div>
          </>
        )}

        {paso === 'form' && (
          <form className="formulario" onSubmit={revisar}>
            <label className="campo"><span>Cédula {clienteConocido && <em className="campo__nota">cliente registrado</em>}</span>
              <input value={form.cedula} onChange={campo('cedula')} onBlur={alSalirDeCedula} inputMode="numeric" pattern="\d{10}"
                title="Cédula ecuatoriana válida de 10 dígitos" maxLength={10} minLength={10} required autoFocus /></label>
            <label className="campo"><span>Nombre completo</span>
              <input value={form.nombre} onChange={campo('nombre')} minLength={3} maxLength={100} required /></label>
            <div className="formulario__fechas">
              <label className="campo"><span>{esCliente ? 'Correo de Google' : 'Correo'}</span>
                <input type="email" value={form.correo} onChange={campo('correo')} maxLength={100} required readOnly={esCliente} /></label>
              <label className="campo"><span>Teléfono (opcional)</span>
                <input value={form.telefono} onChange={campo('telefono')} inputMode="tel" pattern="\d{7,15}" title="Usa de 7 a 15 dígitos" maxLength={15} /></label>
            </div>
            <div className="formulario__fechas">
              <label className="campo"><span>Entrada</span>
                <input type="date" min={hoy} value={form.entrada} onChange={campo('entrada')} required /></label>
              <label className="campo"><span>Salida</span>
                <input type="date" min={sumarDias(form.entrada || hoy, 1)} value={form.salida} onChange={campo('salida')} required /></label>
            </div>
            <p className="formulario__total">
              {cantNoches > 0
                ? <>{cantNoches} {cantNoches === 1 ? 'noche' : 'noches'}, total estimado <strong>{dinero(cantNoches * h.precioBase)}</strong></>
                : 'Elige fechas válidas para ver el total.'}
            </p>
            <div className="formulario__botones">
              <button type="button" className="boton boton--suave" onClick={volverAlDetalle} disabled={ocupado}>Volver</button>
              <button type="submit" className="boton boton--principal" disabled={ocupado || cantNoches === 0}>Revisar y confirmar</button>
            </div>
          </form>
        )}

        {paso === 'factura' && (
          <>
            <Factura habitaciones={[{ numero: h.numero, tipo: h.tipo, precioNoche: h.precioBase, subtotal: cantNoches * h.precioBase }]}
              cliente={form} entrada={form.entrada} salida={form.salida} noches={cantNoches} total={cantNoches * h.precioBase} />
            <div className="formulario__botones">
              <button type="button" className="boton boton--suave" onClick={() => setPaso('form')} disabled={ocupado}>Volver al formulario</button>
              <button type="button" className="boton boton--principal" onClick={confirmar} disabled={ocupado}>
                {ocupado ? 'Procesando…' : 'Confirmar reserva'}
              </button>
            </div>
          </>
        )}

        {paso === 'recibo' && (
          <>
            <Factura habitaciones={recibo.habitaciones} cliente={recibo} entrada={recibo.fechaEntrada} salida={recibo.fechaSalida}
              noches={recibo.noches} total={recibo.total} numero={recibo.id} registradoPor={recibo.creadoPor} />
            <div className="formulario__botones">
              <button type="button" className="boton boton--principal" onClick={() => dialogo.current.close()}>Listo</button>
            </div>
          </>
        )}

        {error && (
          <div className="mensaje mensaje--error" role="alert">
            <p>{error}</p>
            {detalles.length > 1 && <ul>{detalles.map((d) => <li key={d.campo}>{d.mensaje}</li>)}</ul>}
          </div>
        )}
      </div>

      <button type="button" className="modal__cerrar boton boton--texto" onClick={() => dialogo.current.close()}>Cerrar</button>
    </dialog>
  );
}
