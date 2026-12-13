const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cron = require('node-cron');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const PIN_ADMIN = process.env.PIN_ADMIN || '1234';

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const db = new sqlite3.Database('./estetica.db');

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS clientes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    telefono TEXT UNIQUE NOT NULL,
    sellos INTEGER DEFAULT 1,
    ultimo_sello DATETIME DEFAULT CURRENT_TIMESTAMP,
    notificado_30d INTEGER DEFAULT 0
  )`);
});

// Registrar nueva clienta con 1 sello inicial tras ir a la resena de Google
app.post('/api/registrar', (req, res) => {
  const { nombre, telefono } = req.body;
  if (!nombre || !telefono) {
    return res.status(400).json({ error: 'Por favor, introduce tu nombre y telefono.' });
  }

  const telLimpio = telefono.replace(/\s+/g, '');

  db.run(
    `INSERT INTO clientes (nombre, telefono, sellos) VALUES (?, ?, 1)`,
    [nombre.trim(), telLimpio],
    function (err) {
      if (err) {
        return res.status(400).json({ error: 'Este telefono ya tiene una tarjeta activa.' });
      }
      res.json({ id: this.lastID, nombre: nombre.trim(), telefono: telLimpio, sellos: 1 });
    }
  );
});

// Consultar tarjeta existente
app.get('/api/tarjeta/:telefono', (req, res) => {
  const telLimpio = req.params.telefono.replace(/\s+/g, '');
  db.get(`SELECT * FROM clientes WHERE telefono = ?`, [telLimpio], (err, row) => {
    if (!row) return res.status(404).json({ error: 'Tarjeta no encontrada' });
    res.json(row);
  });
});

// Sumar sello desde el panel del centro
app.post('/api/sellar', (req, res) => {
  const { telefono, pinAdmin } = req.body;
  if (pinAdmin !== PIN_ADMIN) {
    return res.status(403).json({ error: 'PIN de administrador incorrecto.' });
  }

  const telLimpio = (telefono || '').replace(/\s+/g, '');
  db.get(`SELECT * FROM clientes WHERE telefono = ?`, [telLimpio], (err, row) => {
    if (!row) return res.status(404).json({ error: 'Clienta no encontrada.' });

    let nuevosSellos = row.sellos >= 7 ? 1 : row.sellos + 1;
    let mensaje = row.sellos >= 7
      ? `Premio canjeado para ${row.nombre}. Tarjeta reiniciada con 1 sello.`
      : `Sello anadido a ${row.nombre}. Ahora tiene ${nuevosSellos} de 7 sellos.`;

    db.run(
      `UPDATE clientes SET sellos = ?, ultimo_sello = CURRENT_TIMESTAMP, notificado_30d = 0 WHERE telefono = ?`,
      [nuevosSellos, telLimpio],
      () => res.json({ mensaje, sellos: nuevosSellos })
    );
  });
});

// Revision diaria a las 11:00 AM para clientas con 30 dias sin sellos
cron.schedule('0 11 * * *', () => {
  const hace30Dias = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  db.all(
    `SELECT * FROM clientes WHERE ultimo_sello <= ? AND notificado_30d = 0`,
    [hace30Dias],
    (err, clientes) => {
      if (err || !clientes) return;
      clientes.forEach((cliente) => {
        const textoNotificacion = `Hola ${cliente.nombre}, te echamos de menos en nuestro centro, mereces un descanso. Ven a cuidarte con nosotros y sigue acumulando puntos para tu tratamiento gratuito.`;
        console.log(`[RECORDATORIO 30 DIAS] Para: ${cliente.telefono} -> ${textoNotificacion}`);

        db.run(`UPDATE clientes SET notificado_30d = 1 WHERE id = ?`, [cliente.id]);
      });
    }
  );
});

app.listen(PORT, () => {
  console.log(`Servidor activo en el puerto ${PORT}`);
});
