function esContrasenaValida(contrasena) {
    return typeof contrasena === 'string'
        && contrasena.length === 8
        && Buffer.byteLength(contrasena, 'utf8') <= 72
        && /[a-z]/.test(contrasena)
        && /[A-Z]/.test(contrasena)
        && /\d/.test(contrasena)
        && /[^A-Za-z0-9]/.test(contrasena);
}

const MENSAJE_CONTRASENA = 'La contraseña debe tener exactamente 8 caracteres con mayúscula, minúscula, número y símbolo.';

module.exports = { esContrasenaValida, MENSAJE_CONTRASENA };
