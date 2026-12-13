const express = require('express');
const { disponibilidad } = require('../sockets/publico');

//rutas sin token
const router = express.Router();

router.get('/disponibilidad', async (req, res) => {
    res.json(await disponibilidad());
});

module.exports = router;
