const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const requestId = require('./middleware/requestId');
const morganMiddleware = require('./logger/morganMiddleware');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const authController = require('./controllers/authController');
const rutas = require('./routes');

const app = express();

//IP real tras proxy
app.set('trust proxy', 'loopback');

app.use(cors());
app.use(requestId);
app.use(morganMiddleware);
app.use(express.json({ limit: '100kb' }));

app.get('/auth/google/callback', authController.callbackGoogle);

//API REST
app.use('/api', rutas);
app.use('/api', notFound);

//frontend compilado
const dist = path.join(__dirname, '..', 'frontend', 'dist');
if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get(/^\/(?!api\/|socket\.io\/).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

//errores al final
app.use(errorHandler);

module.exports = app;
module.exports.dist = dist;
