import { dinero, fechaCorta } from '../utils';

//factura o recibo
export default function Factura({ habitaciones, cliente, entrada, salida, noches, total, numero, registradoPor }) {
  return (
    <table className="factura">
      <tbody>
        {numero && <tr><th>Reserva</th><td>#{numero}</td></tr>}
        <tr><th>Cliente</th><td>{cliente.nombre || cliente.cliente}</td></tr>
        <tr><th>Cédula</th><td>{cliente.cedula}</td></tr>
        <tr><th>Correo</th><td>{cliente.correo}</td></tr>
        <tr><th>Entrada</th><td>{fechaCorta(entrada)}</td></tr>
        <tr><th>Salida</th><td>{fechaCorta(salida)}</td></tr>
        <tr><th>Noches</th><td>{noches}</td></tr>
        {habitaciones.map((h) => (
          <tr key={h.numero}>
            <th>Habitación {h.numero} ({h.tipo})</th>
            <td>{dinero(h.precioNoche)} x {noches} = {dinero(h.subtotal)}</td>
          </tr>
        ))}
        {registradoPor && <tr><th>Registrada por</th><td>{registradoPor}</td></tr>}
        <tr className="factura__total"><th>Total</th><td>{dinero(total)}</td></tr>
      </tbody>
    </table>
  );
}
