const HttpError = require('./HttpError');

//junta errores de validacion
class Validador {
    constructor() {
        this.errores = [];
    }

    error(campo, mensaje) {
        this.errores.push({ campo, mensaje });
        return this;
    }

    //lanza 400 si hay errores
    verificar(mensaje = 'Datos inválidos') {
        if (this.errores.length) {
            const texto = this.errores.length === 1 ? this.errores[0].mensaje : mensaje;
            throw HttpError.badRequest(texto, this.errores);
        }
    }
}

const texto = (v) => (typeof v === 'string' ? v.trim() : '');
const esEntero = (v) => Number.isInteger(v) && v > 0;
const esCorreo = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
function esCedula(v) {
    if (typeof v !== 'string' || !/^\d{10}$/.test(v)) return false;
    const provincia = Number(v.slice(0, 2));
    if ((provincia < 1 || provincia > 24) && provincia !== 30) return false;
    if (Number(v[2]) >= 6) return false;

    let suma = 0;
    for (let i = 0; i < 9; i++) {
        let digito = Number(v[i]) * (i % 2 === 0 ? 2 : 1);
        if (digito > 9) digito -= 9;
        suma += digito;
    }
    return (10 - (suma % 10)) % 10 === Number(v[9]);
}

//id de la ruta
function idDeRuta(valor, nombre = 'id') {
    const id = Number(valor);
    if (!Number.isInteger(id) || id <= 0) throw HttpError.badRequest(`El ${nombre} debe ser un número entero positivo`);
    return id;
}

module.exports = { Validador, texto, esEntero, esCorreo, esCedula, idDeRuta };
