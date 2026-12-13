//cliente de la API
const CLAVE = 'hotelsync_sesion';

export function leerSesion() {
  try { return JSON.parse(sessionStorage.getItem(CLAVE)); } catch { return null; }
}

export function guardarSesion(sesion) {
  try {
    if (sesion) sessionStorage.setItem(CLAVE, JSON.stringify(sesion));
    else sessionStorage.removeItem(CLAVE);
  } catch { /* sin almacenamiento */ }
}

//aviso de sesion vencida
export const EVENTO_SESION_EXPIRADA = 'hotelsync:sesion-expirada';

export async function api(ruta, { metodo = 'GET', cuerpo } = {}) {
  const sesion = leerSesion();
  const cabeceras = { Accept: 'application/json' };
  if (cuerpo !== undefined) cabeceras['Content-Type'] = 'application/json';
  if (sesion && sesion.token) cabeceras.Authorization = `Bearer ${sesion.token}`;

  let res;
  try {
    res = await fetch(`/api${ruta}`, { method: metodo, headers: cabeceras, body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined });
  } catch {
    return { ok: false, status: 0, error: 'No se pudo contactar al servidor. Revisa tu conexión.' };
  }

  const datos = await res.json().catch(() => ({}));
  if (res.ok) return { ok: true, status: res.status, ...(Array.isArray(datos) ? { datos } : datos) };

  if (res.status === 401 && ruta !== '/auth/login') window.dispatchEvent(new Event(EVENTO_SESION_EXPIRADA));
  return { ok: false, status: res.status, error: datos.message || `Error ${res.status}`, detalles: datos.detalles, codigo: datos.codigo, datos: datos.datos };
}
