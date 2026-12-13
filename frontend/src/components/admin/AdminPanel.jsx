import { useState } from 'react';
import Resumen from './Resumen';
import Usuarios from './Usuarios';
import Auditoria from './Auditoria';
import Logs from './Logs';
import CambiosSensibles from './CambiosSensibles';
import Habitaciones from './Habitaciones';

const PESTANAS = [
  { id: 'resumen', texto: 'Resumen' },
  { id: 'habitaciones', texto: 'Habitaciones' },
  { id: 'usuarios', texto: 'Usuarios' },
  { id: 'cambios', texto: 'Cambios sensibles' },
  { id: 'auditoria', texto: 'Auditoría' },
  { id: 'logs', texto: 'Logs' },
];

//vista del administrador
export default function AdminPanel({ estado, avisar, usuario, pendientes = 0 }) {
  const [pestana, setPestana] = useState('resumen');

  return (
    <section className="admin" aria-label="Administración">
      <div className="segmentos pestanas" role="tablist">
        {PESTANAS.map((p) => (
          <button key={p.id} type="button" role="tab" aria-selected={pestana === p.id} aria-pressed={pestana === p.id}
            onClick={() => setPestana(p.id)}>
            {p.texto}{p.id === 'cambios' && pendientes > 0 && <span className="contador">{pendientes}</span>}
          </button>
        ))}
      </div>
      {pestana === 'resumen' && <Resumen version={estado.version} avisar={avisar} />}
      {pestana === 'habitaciones' && <Habitaciones avisar={avisar} version={estado.version} />}
      {pestana === 'usuarios' && <Usuarios avisar={avisar} usuario={usuario} />}
      {pestana === 'cambios' && <CambiosSensibles version={estado.cambiosVersion} avisar={avisar} />}
      {pestana === 'auditoria' && <Auditoria />}
      {pestana === 'logs' && <Logs />}
    </section>
  );
}
