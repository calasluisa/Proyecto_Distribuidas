import { useEffect, useRef, useState } from 'react';
import { ETIQUETAS, ETIQUETAS_RESERVA, dinero, fechaCorta, noches, sumarDias, incluyeHabitacion, esCedula, correoOculto, etiquetaCuenta } from '../utils';
import { imagenesHabitacion } from '../utils/habitacionImagen';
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

//vacio; cliente usa su correo
const FORM_VACIO = (hoy, usuario, esCliente) => ({
  cedula: '', nombre: '', correo: esCliente ? usuario.correo : '',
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
  const [fotoActiva, setFotoActiva] = useState(0);
  const [form, setForm] = useState(() => FORM_VACIO(hoy, usuario, esCliente));
  const [registrado, setRegistrado] = useState(null);
  const [clienteElegido, setClienteElegido] = useState(null);
  const [modoCliente, setModoCliente] = useState('nuevo');
  const [busquedaCliente, setBusquedaCliente] = useState('');
  const [resultadosCliente, setResultadosCliente] = useState([]);
  const [busquedaRealizada, setBusquedaRealizada] = useState(false);
  const [buscandoClientes, setBuscandoClientes] = useState(false);
  const [perfil, setPerfil] = useState(null);
  const cedulaRef = useRef(null);
  const [recibo, setRecibo] = useState(null);
  const [conflicto, setConflicto] = useState(null);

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
    if (!r.ok) return mostrarError(r);
    setAhora(Date.now());
    setRegistrado(null);
    setClienteElegido(null);
    setModoCliente('nuevo');
    setBusquedaCliente('');
    setResultadosCliente([]);
    setBusquedaRealizada(false);
    const vacio = FORM_VACIO(hoy, usuario, esCliente);
    //perfil fijo del cliente
    if (esCliente) {
      const p = await acciones.miPerfil();
      setPerfil(p);
      setForm(p ? { ...vacio, cedula: p.cedula, nombre: p.nombre, telefono: p.telefono || '' } : vacio);
    } else {
      setForm(vacio);
    }
    setPaso('form');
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

  //buscar cliente por cedula
  async function alSalirDeCedula() {
    if (esCliente || registrado || !esCedula(form.cedula)) return;
    const c = await acciones.buscarCliente(form.cedula);
    if (!c) return;
    if (clienteElegido?.soloCuenta) {
      setError('La cédula ya pertenece a un cliente registrado. Busca y selecciona esa ficha para continuar.');
      return;
    }
    setRegistrado(c);
    setClienteElegido(c);
    setForm((f) => ({ ...f, nombre: c.nombre, correo: c.correo, telefono: c.telefono || '' }));
  }

  function cambiarModoCliente(modo) {
    setModoCliente(modo);
    setRegistrado(null);
    setClienteElegido(null);
    setBusquedaCliente('');
    setResultadosCliente([]);
    setBusquedaRealizada(false);
    setForm((f) => ({ ...f, cedula: '', nombre: '', correo: '', telefono: '' }));
    limpiarError();
  }

  function seleccionarCliente(cliente) {
    setClienteElegido(cliente);
    setRegistrado(cliente.soloCuenta ? null : cliente);
    setForm((f) => ({
      ...f,
      cedula: cliente.cedula || '',
      nombre: cliente.nombre,
      correo: cliente.correo,
      telefono: cliente.telefono || '',
    }));
    setBusquedaCliente('');
    setResultadosCliente([]);
    limpiarError();
  }

  async function buscarClientesExistentes() {
    const consulta = busquedaCliente.trim();
    if (consulta.length < 2) {
      setError('Escribe al menos 2 caracteres para buscar un cliente.');
      return;
    }
    limpiarError();
    setBuscandoClientes(true);
    const r = await acciones.buscarClientesReserva(consulta);
    setBuscandoClientes(false);
    if (!r.ok) return mostrarError(r);
    setResultadosCliente(r.datos);
    setBusquedaRealizada(true);
  }

  //cedula equivocada
  function noEsEstaPersona() {
    setRegistrado(null);
    setClienteElegido(null);
    setBusquedaCliente('');
    setResultadosCliente([]);
    setBusquedaRealizada(false);
    setForm((f) => ({ ...f, cedula: '', nombre: '', correo: '', telefono: '' }));
    setTimeout(() => cedulaRef.current && cedulaRef.current.focus(), 0);
  }

  function revisar(e) {
    e.preventDefault();
    limpiarError();
    if (!esCedula(form.cedula)) {
      setError('La cédula debe tener 10 dígitos.');
      return;
    }
    setPaso('factura');
  }

  //usar datos ya registrados
  function usarRegistrados() {
    const reg = { ...form, ...conflicto.registrado, telefono: conflicto.registrado.telefono || '' };
    setForm(reg);
    confirmar(reg);
  }

  function corregirCedula() {
    setConflicto(null);
    setPaso('form');
  }

  async function confirmar(datosCliente = form) {
    limpiarError();
    setConflicto(null);
    setOcupado(true);
    confirmando.current = true;
    const r = await acciones.crearReserva({
      habitacionIds: [h.id], fechaEntrada: form.entrada, fechaSalida: form.salida,
      cliente: {
        cedula: form.cedula.trim(), nombre: datosCliente.nombre.trim(),
        correo: datosCliente.correo.trim(), telefono: (datosCliente.telefono || '').trim(),
      },
    });
    setOcupado(false);
    //cedula de otro cliente
    if (!r.ok && r.codigo === 'CLIENTE_EXISTENTE') {
      confirmando.current = false;
      setConflicto(r.datos);
      return;
    }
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
    const valor = nombre === 'cedula' ? e.target.value.replace(/\D/g, '') : e.target.value;
    setForm({ ...form, [nombre]: valor });
    if (nombre === 'cedula') setError('');
  };
  const cantNoches = form.salida > form.entrada ? noches(form.entrada, form.salida) : 0;
  const segundos = bloqueo ? Math.max(0, Math.ceil((bloqueo.expiraEn - ahora) / 1000)) : 0;
  const delaHabitacion = reservas.filter((r) => incluyeHabitacion(r, h.id));
  const fotos = imagenesHabitacion(h.tipo);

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

      <figure className="modal__foto">
        <img src={fotos[fotoActiva]} alt={`Habitación ${h.numero}, ${h.tipo}, vista ${fotoActiva + 1}`} />
        <figcaption>Habitación {h.numero} · Vista {fotoActiva + 1} de {fotos.length}</figcaption>
      </figure>
      {fotos.length > 1 && (
        <div className="modal__galeria" aria-label="Fotos de la habitación">
          {fotos.map((foto, indice) => (
            <button key={foto} type="button" className="modal__miniatura" aria-label={`Ver foto ${indice + 1}`}
              aria-pressed={fotoActiva === indice} onClick={() => setFotoActiva(indice)}>
              <img src={foto} alt="" />
            </button>
          ))}
        </div>
      )}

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
            {!esCliente && (
              <section className="cliente-reserva" aria-label="Seleccionar cliente para la reserva">
                <p className="cliente-reserva__titulo">Cliente de la reserva</p>
                <div className="cliente-reserva__modos" role="group" aria-label="Modo de selección del cliente">
                  <button type="button" aria-pressed={modoCliente === 'nuevo'} onClick={() => cambiarModoCliente('nuevo')}>
                    Registrar nuevo
                  </button>
                  <button type="button" aria-pressed={modoCliente === 'buscar'} onClick={() => cambiarModoCliente('buscar')}>
                    Seleccionar existente
                  </button>
                </div>
                {modoCliente === 'buscar' && !clienteElegido && (
                  <div className="cliente-reserva__busqueda">
                    <label className="campo">
                      <span>Buscar por cédula, nombre o correo</span>
                      <input value={busquedaCliente} maxLength={100} placeholder="Escribe al menos 2 caracteres"
                        onChange={(e) => {
                          setBusquedaCliente(e.target.value);
                          setResultadosCliente([]);
                          setBusquedaRealizada(false);
                        }}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); buscarClientesExistentes(); } }} />
                    </label>
                    <button type="button" className="boton boton--suave" onClick={buscarClientesExistentes}
                      disabled={buscandoClientes || busquedaCliente.trim().length < 2}>
                      {buscandoClientes ? 'Buscando…' : 'Buscar cliente'}
                    </button>
                    {resultadosCliente.length > 0 ? (
                      <ul className="cliente-reserva__resultados" aria-label="Resultados de clientes">
                        {resultadosCliente.map((cliente) => {
                          const clave = cliente.soloCuenta ? `cuenta-${cliente.usuarioId}` : `cliente-${cliente.id}`;
                          const detalle = cliente.soloCuenta
                            ? `${cliente.activo ? '' : 'Cuenta desactivada · '}${etiquetaCuenta(cliente.cuenta)} · cuenta sin ficha`
                            : `${cliente.vinculado ? `${etiquetaCuenta(cliente.cuenta)} · ` : ''}${cliente.reservas === 1 ? '1 reserva anterior' : `${cliente.reservas} reservas anteriores`}`;
                          return (
                            <li key={clave}>
                              <button type="button" className="cliente-reserva__opcion" onClick={() => seleccionarCliente(cliente)}>
                                <span>{cliente.nombre}</span>
                                <small>{cliente.correo} · {detalle}</small>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : busquedaRealizada && !buscandoClientes ? (
                      <p className="cliente-reserva__vacio">No se encontraron clientes con esos datos.</p>
                    ) : null}
                  </div>
                )}
              </section>
            )}

            <label className="campo"><span>Cédula</span>
              <input ref={cedulaRef} value={form.cedula} onChange={campo('cedula')} onBlur={alSalirDeCedula} inputMode="numeric" pattern="\d{10}"
                title="10 dígitos" maxLength={10} minLength={10} required autoFocus
                readOnly={!!registrado || (esCliente && !!perfil)} /></label>

            {clienteElegido?.soloCuenta && !registrado && (
              <div className="tarjeta-cliente">
                <p className="tarjeta-cliente__titulo">Cuenta seleccionada · {etiquetaCuenta(clienteElegido.cuenta)}</p>
                <p>{clienteElegido.nombre} · {correoOculto(clienteElegido.correo)}</p>
                <p>Ingresa su cédula para crear su ficha de cliente y vincular la reserva.</p>
                <button type="button" className="boton boton--texto" onClick={noEsEstaPersona}>Cambiar cliente</button>
              </div>
            )}

            {registrado ? (
              <div className="tarjeta-cliente">
                <p className="tarjeta-cliente__titulo">Cliente registrado</p>
                <p className="tarjeta-cliente__nombre">{registrado.nombre}
                  {registrado.vinculado && <span className="insignia insignia--en_curso">{etiquetaCuenta(registrado.cuenta)}</span>}</p>
                <p>{correoOculto(registrado.correo)} · {registrado.telefono || 'sin teléfono'}</p>
                <p>{registrado.reservas === 1 ? '1 reserva anterior' : `${registrado.reservas} reservas anteriores`}</p>
                <div className="tarjeta-cliente__pie">
                  <span>Para corregir sus datos usa la sección Clientes.</span>
                  <button type="button" className="boton boton--texto boton--peligro" onClick={noEsEstaPersona}>Cambiar cliente</button>
                </div>
              </div>
            ) : (
              <>
                <label className="campo"><span>Nombre completo</span>
                  <input value={form.nombre} onChange={campo('nombre')} minLength={3} maxLength={100} required
                    readOnly={(esCliente && !!perfil) || !!clienteElegido} /></label>
                <div className="formulario__fechas">
                  <label className="campo"><span>{esCliente ? 'Correo de tu cuenta' : 'Correo'}</span>
                    <input type="email" value={form.correo} onChange={campo('correo')} maxLength={100} required
                      readOnly={esCliente || !!clienteElegido} /></label>
                  <label className="campo"><span>Teléfono (opcional)</span>
                    <input value={form.telefono} onChange={campo('telefono')} inputMode="tel" pattern="\d{7,15}" title="Usa de 7 a 15 dígitos" maxLength={15} /></label>
                </div>
                {esCliente && (
                  <p className="mensaje">
                    {perfil
                      ? 'Tu cédula y tu nombre están fijos. Para corregirlos acércate a recepción.'
                      : 'Tu cédula y tu nombre quedarán fijos en tu perfil después de esta reserva.'}
                  </p>
                )}
              </>
            )}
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

        {paso === 'factura' && conflicto && (
          <div className="conflicto" role="alert">
            <h3>Esta cédula ya está registrada</h3>
            <p>La cédula <strong>{form.cedula}</strong> pertenece a otro cliente con datos distintos. Desde una reserva no se modifican
              datos: corrige la cédula o reserva con los datos registrados. Para editar al cliente usa la sección Clientes.</p>
            <table className="conflicto__tabla">
              <thead><tr><th /><th>Registrado</th><th>Escribiste</th></tr></thead>
              <tbody>
                {['nombre', 'correo', 'telefono'].map((c) => (
                  <tr key={c} className={conflicto.diferencias.includes(c) ? 'conflicto__distinto' : ''}>
                    <th>{c === 'telefono' ? 'Teléfono' : c[0].toUpperCase() + c.slice(1)}</th>
                    <td>{conflicto.registrado[c] || '-'}</td>
                    <td>{form[c] || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="formulario__botones">
              <button type="button" className="boton boton--suave" onClick={corregirCedula} disabled={ocupado}>Corregir la cédula</button>
              <button type="button" className="boton boton--principal" onClick={usarRegistrados} disabled={ocupado}>Usar los datos registrados</button>
            </div>
          </div>
        )}

        {paso === 'factura' && !conflicto && (
          <>
            <Factura habitaciones={[{ numero: h.numero, tipo: h.tipo, precioNoche: h.precioBase, subtotal: cantNoches * h.precioBase }]}
              cliente={form} entrada={form.entrada} salida={form.salida} noches={cantNoches} total={cantNoches * h.precioBase} />
            <div className="formulario__botones">
              <button type="button" className="boton boton--suave" onClick={() => setPaso('form')} disabled={ocupado}>Volver al formulario</button>
              <button type="button" className="boton boton--principal" onClick={() => confirmar()} disabled={ocupado}>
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
