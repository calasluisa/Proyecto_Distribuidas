import { io } from 'socket.io-client';

//socket con JWT
export function crearSocket(token) {
  return io({ auth: { token }, autoConnect: true });
}

//emite y espera respuesta
export function pedir(socket, evento, datos) {
  return socket
    .timeout(8000)
    .emitWithAck(evento, datos)
    .catch(() => ({ ok: false, error: 'El servidor no respondió. Revisa tu conexión.' }));
}

//canal publico sin token
export function crearSocketPublico() {
  return io('/publico');
}
