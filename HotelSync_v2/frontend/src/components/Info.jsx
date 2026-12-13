import { useState } from 'react';

//icono con ayuda breve
export default function Info({ texto }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <span className="info" onMouseEnter={() => setAbierto(true)} onMouseLeave={() => setAbierto(false)}>
      <button type="button" className="info__boton" aria-label="Más información" aria-expanded={abierto}
        onClick={() => setAbierto((a) => !a)} onBlur={() => setAbierto(false)}>i</button>
      {abierto && <span className="info__texto" role="tooltip">{texto}</span>}
    </span>
  );
}
