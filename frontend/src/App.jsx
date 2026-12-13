import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useHotel } from './hooks/useHotel';
import { api, leerSesion, guardarSesion, EVENTO_SESION_EXPIRADA } from './api';
import Inicio from './components/Inicio';
import Login from './components/Login';
import Header from './components/Header';
import Filtros from './components/Filtros';
import PanelHabitaciones from './components/PanelHabitaciones';
import ListaReservas from './components/ListaReservas';
import Bitacora from './components/Bitacora';
import ModalHabitacion from './components/ModalHabitacion';
import AdminPanel from './components/admin/AdminPanel';
import Clientes from './components/Clientes';
import CambioContrasena from './components/CambioContrasena';

const FILTROS_INICIALES = { piso: 'todos', tipo: 'todos', estado: 'todos' };

export default function App() {
  const [sesion, setSesion] = useState(leerSesion);
  const [pantalla, setPantalla] = useState('inicio');
  const [avisoLogin, setAvisoLogin] = useState('');
  const [acceso, setAcceso] = useState('cliente');
  const [avisoCuenta, setAvisoCuenta] = useState('');
  const [oauthProcesando, setOauthProcesando] = useState(false);
  const callbackGoogleProcesado = useRef(false);

  useEffect(() => {
    if (callbackGoogleProcesado.current) return;
    const parametros = new URLSearchParams(window.location.hash.slice(1));
    const ticket = parametros.get('google_ticket');
    const errorGoogle = parametros.get('google_error');
    if (!ticket && !errorGoogle) return;

    callbackGoogleProcesado.current = true;
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`);
    setPantalla('login');
    if (errorGoogle) {
      const mensajes = {
        cancelled: 'Se canceló el inicio de sesión con Google.',
        personal: 'Las cuentas del personal inician sesión con correo y contraseña en el acceso del personal.',
      };
      setAvisoLogin(mensajes[errorGoogle] || 'No se pudo iniciar sesión con Google. Intenta de nuevo.');
      return;
    }

    setOauthProcesando(true);
    api('/auth/google/intercambiar', { metodo: 'POST', cuerpo: { ticket } }).then((resultado) => {
      setOauthProcesando(false);
      if (!resultado.ok) {
        setAvisoLogin(resultado.error);
        return;
      }
      const datos = { token: resultado.token, usuario: resultado.usuario };
      if (resultado.contrasenaAnulada) {
        setAvisoCuenta('Google confirmó que este correo es tuyo. Por seguridad anulamos la contraseña anterior de la cuenta; crea una nueva.');
      }
      guardarSesion(datos);
      setAvisoLogin('');
      setSesion(datos);
    });
  }, []);

  //con motivo va al login
  const cerrarSesion = useCallback((motivo = '') => {
    guardarSesion(null);
    setSesion(null);
    setAvisoLogin(motivo);
    setPantalla(motivo ? 'login' : 'inicio');
  }, []);

  //401 vuelve al login
  useEffect(() => {
    const alExpirar = () => cerrarSesion('Tu sesión expiró o fue desactivada. Inicia sesión de nuevo.');
    window.addEventListener(EVENTO_SESION_EXPIRADA, alExpirar);
    return () => window.removeEventListener(EVENTO_SESION_EXPIRADA, alExpirar);
  }, [cerrarSesion]);

  function iniciarSesion(datos) {
    guardarSesion(datos);
    setAvisoLogin('');
    setSesion(datos);
  }

  function actualizarSesion(datos) {
    guardarSesion(datos);
    setSesion(datos);
  }

  if (!sesion) {
    const entrar = (tipo) => { setAcceso(tipo); setAvisoLogin(''); setPantalla('login'); };
    if (pantalla === 'inicio') return <Inicio alEntrar={entrar} />;
    return <Login key={acceso} acceso={acceso} alEntrar={iniciarSesion} aviso={avisoLogin} oauthProcesando={oauthProcesando}
      cambiarAcceso={entrar} volver={() => { setAvisoLogin(''); setPantalla('inicio'); }} />;
  }
  const requiereContrasena = sesion.usuario.contrasenaConfigurada === false
    || (sesion.usuario.rol === 'cliente' && sesion.usuario.contrasenaConfigurada !== true);
  if (requiereContrasena) {
    return <CambioContrasena key={sesion.usuario.id} usuario={sesion.usuario} obligatoria aviso={avisoCuenta}
      onCompletar={(datos) => { setAvisoCuenta(''); actualizarSesion(datos); }} />;
  }
  return <Panel sesion={sesion} cerrarSesion={cerrarSesion} actualizarSesion={actualizarSesion} />;
}

function Panel({ sesion, cerrarSesion, actualizarSesion }) {
  const { estado, destacadas, acciones, miSocketId } = useHotel(sesion, cerrarSesion);
  const [vista, setVista] = useState(sesion.usuario.rol === 'admin' ? 'admin' : 'panel');
  const [filtros, setFiltros] = useState(FILTROS_INICIALES);
  const [abierta, setAbierta] = useState(null);   //habitacion abierta
  const [aviso, setAviso] = useState(null);
  const esAdmin = sesion.usuario.rol === 'admin';
  const esCliente = sesion.usuario.rol === 'cliente';
  const [pendientes, setPendientes] = useState(0);

  //cambios sensibles sin revisar
  useEffect(() => {
    if (!esAdmin) return;
    api('/admin/cambios-sensibles').then((r) => { if (r.ok) setPendientes(r.pendientes); });
  }, [esAdmin, estado.cambiosVersion]);

  //aviso al admin
  useEffect(() => {
    if (esAdmin && estado.ultimoCambio && estado.ultimoCambio.descripcion) {
      setAviso({ texto: `Cambio sensible: ${estado.ultimoCambio.descripcion}`, tipo: 'ok' });
    }
  }, [esAdmin, estado.ultimoCambio]);

  useEffect(() => {
    if (!aviso) return undefined;
    const t = setTimeout(() => setAviso(null), 4000);
    return () => clearTimeout(t);
  }, [aviso]);

  const conteos = useMemo(() => {
    const c = {};
    estado.habitaciones.forEach((h) => { c[h.estado] = (c[h.estado] || 0) + 1; });
    return c;
  }, [estado.habitaciones]);

  const visibles = useMemo(() => estado.habitaciones.filter((h) =>
    (filtros.piso === 'todos' || h.piso === filtros.piso) &&
    (filtros.tipo === 'todos' || h.tipoId === filtros.tipo) &&
    (filtros.estado === 'todos' || h.estado === filtros.estado)
  ), [estado.habitaciones, filtros]);

  const avisar = (texto, tipo = 'ok') => setAviso({ texto, tipo });

  const cabecera = (
    <Header usuario={sesion.usuario} conectado={estado.conectado} hoy={estado.hoy}
      vista={vista} setVista={setVista} esAdmin={esAdmin} salir={() => cerrarSesion()}
      actualizarSesion={actualizarSesion} pendientes={pendientes} />
  );

  if (!estado.cargado) {
    return <div className="app">{cabecera}<p className="cargando">Cargando habitaciones…</p></div>;
  }

  const habitacionAbierta = abierta ? estado.habitaciones.find((h) => h.id === abierta) : null;
  const hayFiltros = filtros.piso !== 'todos' || filtros.tipo !== 'todos' || filtros.estado !== 'todos';

  async function cancelarReserva(reserva) {
    if (!window.confirm(`¿Cancelar la reserva #${reserva.id} de ${reserva.cliente}?`)) return;
    const r = await acciones.cancelarReserva(reserva.id);
    avisar(r.ok ? `Reserva #${reserva.id} cancelada.` : r.error, r.ok ? 'ok' : 'error');
  }

  return (
    <div className="app">
      {cabecera}

      {vista === 'admin' && esAdmin && (
        <AdminPanel estado={estado} avisar={avisar} usuario={sesion.usuario} pendientes={pendientes} />
      )}
      {vista === 'clientes' && !esCliente && <Clientes avisar={avisar} usuario={sesion.usuario} version={estado.version} />}
      {vista === 'panel' && (
        <>
          <Filtros filtros={filtros} setFiltros={setFiltros} pisos={estado.pisos} tipos={estado.tipos} conteos={conteos} />
          <div className="contenido">
            <main>
              <PanelHabitaciones pisos={estado.pisos} habitaciones={visibles} bloqueos={estado.bloqueos}
                miSocketId={miSocketId} destacadas={destacadas} onAbrir={setAbierta}
                hayFiltros={hayFiltros} limpiarFiltros={() => setFiltros(FILTROS_INICIALES)} />
            </main>
            <aside className="lateral">
              <ListaReservas reservas={estado.reservas} onCancelar={cancelarReserva}
                titulo={esCliente ? 'Mis reservas' : 'Reservas vigentes'}
                esCliente={esCliente}
                onAbrir={(r) => setAbierta(r.habitaciones[0] && r.habitaciones[0].id)} />
              {!esCliente && <Bitacora eventos={estado.eventos} />}
            </aside>
          </div>
        </>
      )}

      {habitacionAbierta && vista === 'panel' && (
        <ModalHabitacion key={habitacionAbierta.id} habitacion={habitacionAbierta} reservas={estado.reservas}
          bloqueo={estado.bloqueos[habitacionAbierta.id]} miSocketId={miSocketId} hoy={estado.hoy}
          acciones={acciones} avisar={avisar} onCerrar={() => setAbierta(null)}
          esCliente={esCliente} usuario={sesion.usuario} />
      )}

      {aviso && <p className={`aviso aviso--${aviso.tipo}`} role="status">{aviso.texto}</p>}
    </div>
  );
}
