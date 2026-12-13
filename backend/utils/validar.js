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
// diez dígitos
const esCedula = (v) => typeof v === 'string' && /^\d{10}$/.test(v);

//id de la ruta
function idDeRuta(valor, nombre = 'id') {
    const id = Number(valor);
    if (!Number.isInteger(id) || id <= 0) throw HttpError.badRequest(`El ${nombre} debe ser un número entero positivo`);
    return id;
}

module.exports = { Validador, texto, esEntero, esCorreo, esCedula, idDeRuta };
