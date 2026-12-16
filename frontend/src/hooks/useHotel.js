import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { crearSocket, pedir } from '../socket';
import { api } from '../api';

const inicial = {
  conectado: false, cargado: false, hoy: '', version: 0, cambiosVersion: 0, ultimoCambio: null,
  pisos: [], tipos: [], habitaciones: [], reservas: [], bloqueos: {}, eventos: [],
};

const porFecha = (a, b) => a.fechaEntrada.localeCompare(b.fechaEntrada) || a.id - b.id;

function reducer(estado, accion) {
  switch (accion.tipo) {
    //aviso de cambio sensible
    case 'cambioSensible':
      return { ...estado, cambiosVersion: estado.cambiosVersion + 1, ultimoCambio: accion.datos };
    case 'conexion':
      return { ...estado, conectado: accion.valor };
    case 'init': {
      const d = accion.datos;
      return {
        ...estado, cargado: true, hoy: d.hoy, pisos: d.pisos, tipos: d.tipos, version: estado.version + 1,
        habitaciones: d.habitaciones, reservas: d.reservas, eventos: d.eventos,
        bloqueos: Object.fromEntries(d.bloqueos.map((b) => [b.habitacionId, b])),
      };
    }
    //habitaciones actualizadas
    case 'habitaciones': {
      const nuevas = new Map(accion.habitaciones.map((h) => [h.id, h]));
      return { ...estado, version: estado.version + 1, habitaciones: estado.habitaciones.map((h) => nuevas.get(h.id) || h) };
    }
    case 'reserva': {
      const r = accion.reserva;
      const resto = estado.reservas.filter((x) => x.id !== r.id);
      const vigente = r.estado === 'activa' || r.estado === 'en_curso';
      return { ...estado, reservas: vigente ? [...resto, r].sort(porFecha) : resto };
    }
    case 'bloqueo':
      return { ...estado, bloqueos: { ...estado.bloqueos, [accion.bloqueo.habitacionId]: accion.bloqueo } };
    case 'desbloqueo': {
      const { [accion.habitacionId]: _quitado, ...resto } = estado.bloqueos;
      return { ...estado, bloqueos: resto };
    }
    case 'evento':
      if (estado.eventos.some((e) => e.id === accion.evento.id)) return estado;
      return { ...estado, eventos: [accion.evento, ...estado.eventos].slice(0, 30) };
    default:
      return estado;
  }
}

//estado en tiempo real
export function useHotel(sesion, alSesionInvalida) {
  const [estado, dispatch] = useReducer(reducer, inicial);
  const [destacadas, setDestacadas] = useState({}); //habitaciones que cambio otro usuario
  const socketRef = useRef(null);
  const usuarioId = sesion ? sesion.usuario.id : null;

  const destacar = useCallback((ids) => {
    setDestacadas((d) => ({ ...d, ...Object.fromEntries(ids.map((id) => [id, true])) }));
    setTimeout(() => setDestacadas((d) => {
      const copia = { ...d };
      ids.forEach((id) => delete copia[id]);
      return copia;
    }), 1600);
  }, []);

  useEffect(() => {
    if (!sesion) return undefined;
    const socket = crearSocket(sesion.token);
    socketRef.current = socket;

    const recargar = async () => {
      const r = await pedir(socket, 'pedir-estado');
      if (r.ok) dispatch({ tipo: 'init', datos: r.estado });
    };

    //aplicar cambios recibidos
    const alCambiar = ({ habitaciones, reserva, porId }) => {
      dispatch({ tipo: 'habitaciones', habitaciones });
      if (reserva) dispatch({ tipo: 'reserva', reserva });
      if (porId !== usuarioId) destacar(habitaciones.map((h) => h.id));
    };

    socket.on('connect', () => dispatch({ tipo: 'conexion', valor: true }));
    socket.on('disconnect', (motivo) => {
      dispatch({ tipo: 'conexion', valor: false });
      //servidor cerro la sesion
      if (motivo === 'io server disconnect') alSesionInvalida('El servidor cerró tu sesión. Inicia sesión de nuevo.');
    });
    //token rechazado
    socket.on('connect_error', (err) => {
      dispatch({ tipo: 'conexion', valor: false });
      if (/token|sesión|desactivado/i.test(err.message)) alSesionInvalida(err.message);
    });
    socket.on('init', (datos) => dispatch({ tipo: 'init', datos }));
    socket.on('habitacion-bloqueada', (bloqueo) => dispatch({ tipo: 'bloqueo', bloqueo }));
    socket.on('habitacion-desbloqueada', ({ habitacionId }) => dispatch({ tipo: 'desbloqueo', habitacionId }));
    socket.on('reserva-creada', alCambiar);
    socket.on('reserva-cancelada', alCambiar);
    socket.on('estado-cambiado', alCambiar);
    socket.on('evento-nuevo', (evento) => dispatch({ tipo: 'evento', evento }));
    socket.on('estado-reiniciado', recargar);
    socket.on('catalogo-cambiado', recargar);
    socket.on('cambio-sensible', (datos) => dispatch({ tipo: 'cambioSensible', datos }));

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [sesion, usuarioId, destacar, alSesionInvalida]);

  //operaciones por la API
  const acciones = {
    async bloquear(habitacionId) {
      const r = await pedir(socketRef.current, 'bloquear-habitacion', habitacionId);
      if (r.ok) dispatch({ tipo: 'bloqueo', bloqueo: r.bloqueo });
      return r;
    },
    desbloquear: (habitacionId) => pedir(socketRef.current, 'desbloquear-habitacion', habitacionId),
    async crearReserva(datos) {
      const r = await api('/reservas', { metodo: 'POST', cuerpo: datos });
      if (r.ok) { dispatch({ tipo: 'habitaciones', habitaciones: r.habitaciones }); dispatch({ tipo: 'reserva', reserva: r.reserva }); }
      return r;
    },
    async cancelarReserva(reservaId, motivo) {
      const r = await api(`/reservas/${reservaId}/cancelar`, { metodo: 'PATCH', cuerpo: { motivo } });
      if (r.ok) { dispatch({ tipo: 'habitaciones', habitaciones: r.habitaciones }); dispatch({ tipo: 'reserva', reserva: r.reserva }); }
      return r;
    },
    async cambiarEstado(habitacionId, accion) {
      const r = await api(`/habitaciones/${habitacionId}/estado`, { metodo: 'PATCH', cuerpo: { accion } });
      if (r.ok) {
        dispatch({ tipo: 'habitaciones', habitaciones: r.habitaciones });
        if (r.reserva) dispatch({ tipo: 'reserva', reserva: r.reserva });
      }
      return r;
    },
    async miPerfil() {
      const r = await api('/perfil');
      return r.ok ? r.perfil : null;
    },
    async buscarCliente(cedula) {
      const r = await api(`/clientes?cedula=${encodeURIComponent(cedula)}`);
      return r.ok && r.datos.length ? r.datos[0] : null;
    },
    buscarClientesReserva(q) {
      return api(`/clientes/para-reserva?q=${encodeURIComponent(q)}`);
    },
  };

  return { estado, destacadas, acciones, miSocketId: socketRef.current ? socketRef.current.id : null };
}
