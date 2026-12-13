import { useState } from 'react';
import Resumen from './Resumen';
import Empleados from './Empleados';
import Auditoria from './Auditoria';
import Logs from './Logs';

const PESTANAS = [
  { id: 'resumen', texto: 'Resumen' },
  { id: 'empleados', texto: 'Empleados' },
  { id: 'auditoria', texto: 'Auditoría' },
  { id: 'logs', texto: 'Logs' },
];

//vista del administrador
export default function AdminPanel({ estado, avisar, usuario }) {
  const [pestana, setPestana] = useState('resumen');

  return (
    <section className="admin" aria-label="Administración">
      <div className="segmentos pestanas" role="tablist">
        {PESTANAS.map((p) => (
          <button key={p.id} type="button" role="tab" aria-selected={pestana === p.id} aria-pressed={pestana === p.id}
            onClick={() => setPestana(p.id)}>{p.texto}</button>
        ))}
      </div>
      {pestana === 'resumen' && <Resumen version={estado.version} avisar={avisar} />}
      {pestana === 'empleados' && <Empleados avisar={avisar} usuario={usuario} />}
      {pestana === 'auditoria' && <Auditoria />}
      {pestana === 'logs' && <Logs />}
    </section>
  );
}
