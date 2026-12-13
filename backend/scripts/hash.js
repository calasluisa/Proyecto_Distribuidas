//uso: npm run hash
const bcrypt = require('bcryptjs');

const clave = process.argv[2];
if (!clave) {
    console.log('Uso: npm run hash -- "MiClave"');
    process.exit(1);
}
console.log(bcrypt.hashSync(clave, 10));
