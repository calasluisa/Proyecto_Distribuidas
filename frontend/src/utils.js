export const ESTADOS = ['disponible', 'reservada', 'ocupada', 'limpieza', 'mantenimiento'];

export const ETIQUETAS = {
  disponible: 'Disponible',
  reservada: 'Reservada',
  ocupada: 'Ocupada',
  limpieza: 'En limpieza',
  mantenimiento: 'Mantenimiento',
};

export const ETIQUETAS_RESERVA = { activa: 'Activa', en_curso: 'En curso', finalizada: 'Finalizada', cancelada: 'Cancelada' };

export const ROLES = { admin: 'Administrador', recepcionista: 'Recepcionista', cliente: 'Cliente' };

export const esCedula = (cedula) => /^\d{10}$/.test(cedula);

export function esContrasenaValida(contrasena) {
  return typeof contrasena === 'string'
    && contrasena.length >= 8
    && /[a-z]/.test(contrasena)
    && /[A-Z]/.test(contrasena)
    && /\d/.test(contrasena)
    && /[^A-Za-z0-9]/.test(contrasena);
}

//suma dias a fecha
export function sumarDias(fecha, dias) {
  const d = new Date(fecha + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function noches(entrada, salida) {
  return Math.round((Date.parse(salida + 'T00:00:00Z') - Date.parse(entrada + 'T00:00:00Z')) / 86400000);
}

export function fechaCorta(fecha) {
  return new Date(fecha + 'T00:00:00').toLocaleDateString('es-EC', { day: 'numeric', month: 'short' });
}

export function fechaLarga(fecha) {
  if (!fecha) return '';
  return new Date(fecha + 'T00:00:00').toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' });
}

//fecha y hora corta
export function fechaHora(texto) {
  return String(texto || '').slice(0, 16).replace('T', ' ');
}

export const dinero = (valor) => `$${Number(valor).toFixed(2)}`;

export const numerosHabitaciones = (reserva) => (reserva.habitaciones || []).map((h) => h.numero).join(', ');

//reserva incluye habitacion
export const incluyeHabitacion = (reserva, habitacionId) => (reserva.habitaciones || []).some((h) => h.id === habitacionId);

//correo parcialmente oculto
//etiqueta de la cuenta
export const etiquetaCuenta = (cuenta) => (cuenta === 'google' ? 'Cuenta Google' : 'Cuenta con correo');

export function correoOculto(correo) {
  const [usuario, dominio] = String(correo || '').split('@');
  if (!dominio) return correo || '';
  const visible = usuario.length <= 2 ? usuario[0] : `${usuario[0]}${'*'.repeat(Math.min(usuario.length - 2, 6))}${usuario.slice(-1)}`;
  return `${visible}@${dominio}`;
}
