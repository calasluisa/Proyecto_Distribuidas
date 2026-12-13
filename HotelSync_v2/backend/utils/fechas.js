//fecha de hoy
function hoy() {
    const d = new Date();
    const mes = String(d.getMonth() + 1).padStart(2, '0');
    const dia = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${mes}-${dia}`;
}

//fecha valida
function esFecha(texto) {
    if (typeof texto !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
    const d = new Date(texto + 'T00:00:00Z');
    return !isNaN(d) && d.toISOString().slice(0, 10) === texto;
}

//noches entre fechas
function noches(entrada, salida) {
    return Math.round((Date.parse(salida + 'T00:00:00Z') - Date.parse(entrada + 'T00:00:00Z')) / 86400000);
}

//sumar dias
function sumarDias(fecha, dias) {
    const d = new Date(fecha + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + dias);
    return d.toISOString().slice(0, 10);
}

module.exports = { hoy, esFecha, noches, sumarDias };
