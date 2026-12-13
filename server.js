const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cron = require('node-cron');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(__dirname));

const CLAVE_MAESTRA = 'admin2026';

const db = new sqlite3.Database('./estetica_saas.db');

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS centros (
    slug TEXT PRIMARY KEY,
    nombre TEXT,
    google_url TEXT,
    premio TEXT,
    pin TEXT
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS clientes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    centro_slug TEXT,
    nombre TEXT,
    telefono TEXT,
    sellos INTEGER DEFAULT 0,
    ultimo_sello DATETIME DEFAULT CURRENT_TIMESTAMP,
    notificado_30d INTEGER DEFAULT 0,
    UNIQUE(centro_slug, telefono)
  )`);

  db.run(
    `INSERT OR IGNORE INTO centros (slug, nombre, google_url, premio, pin) VALUES (?, ?, ?, ?, ?)`,
    ['demo', 'Centro de Estética Demo', 'https://www.google.com', 'Tratamiento facial gratuito', '1234']
  );
});

app.post('/api/superadmin/crear-centro', (req, res) => {
  const { clave, nombre, slug, google_url, premio, pin } = req.body;
  if (clave !== CLAVE_MAESTRA) {
    return res.status(403).json({ error: 'Contraseña maestra incorrecta.' });
  }
  const cleanSlug = (slug || nombre).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');
  db.run(
    `INSERT OR REPLACE INTO centros (slug, nombre, google_url, premio, pin) VALUES (?, ?, ?, ?, ?)`,
    [cleanSlug, nombre, google_url, premio || 'Tratamiento gratuito', pin || '1234'],
    function (err) {
      if (err) return res.status(500).json({ error: 'Error al guardar el centro.' });
      res.json({ ok: true, slug: cleanSlug });
    }
  );
});

app.get('/api/superadmin/centros', (req, res) => {
  if (req.query.clave !== CLAVE_MAESTRA) {
    return res.status(403).json({ error: 'Contraseña maestra incorrecta.' });
  }
  db.all(`SELECT * FROM centros`, [], (err, rows) => {
    if (err) return res.status(500).json({ error: 'Error al consultar centros.' });
    res.json(rows);
  });
});

app.get('/api/centro/:slug', (req, res) => {
  db.get(`SELECT slug, nombre, google_url, premio FROM centros WHERE slug = ?`, [req.params.slug], (err, row) => {
    if (!row) return res.status(404).json({ error: 'Centro no encontrado.' });
    res.json(row);
  });
});

app.post('/api/registrar', (req, res) => {
  const { centro_slug, nombre, telefono } = req.body;
  if (!nombre || !telefono) return res.status(400).json({ error: 'Rellena nombre y teléfono.' });

  db.run(
    `INSERT INTO clientes (centro_slug, nombre, telefono, sellos) VALUES (?, ?, ?, 1)`,
    [centro_slug, nombre.trim(), telefono.trim()],
    function (err) {
      if (err) return res.status(400).json({ error: 'Este teléfono ya tiene tarjeta en este centro.' });
      res.json({ id: this.lastID, centro_slug, nombre: nombre.trim(), sellos: 1 });
    }
  );
});

app.get('/api/tarjeta/:centro_slug/:telefono', (req, res) => {
  db.get(
    `SELECT * FROM clientes WHERE centro_slug = ? AND telefono = ?`,
    [req.params.centro_slug, req.params.telefono.trim()],
    (err, row) => {
      if (!row) return res.status(404).json({ error: 'Tarjeta no encontrada' });
      res.json(row);
    }
  );
});

app.post('/api/sellar', (req, res) => {
  const { centro_slug, telefono, pinAdmin } = req.body;
  db.get(`SELECT pin FROM centros WHERE slug = ?`, [centro_slug], (err, centro) => {
    if (!centro) return res.status(404).json({ error: 'Centro no encontrado' });
    if (centro.pin !== pinAdmin) return res.status(403).json({ error: 'PIN incorrecto' });

    db.get(
      `SELECT sellos FROM clientes WHERE centro_slug = ? AND telefono = ?`,
      [centro_slug, telefono.trim()],
      (err, row) => {
        if (!row) return res.status(404).json({ error: 'Clienta no encontrada' });
        const nuevosSellos = row.sellos >= 7 ? 1 : row.sellos + 1;
        db.run(
          `UPDATE clientes SET sellos = ?, ultimo_sello = CURRENT_TIMESTAMP, notificado_30d = 0 WHERE centro_slug = ? AND telefono = ?`,
          [nuevosSellos, centro_slug, telefono.trim()],
          () => res.json({ mensaje: `Sello añadido (${nuevosSellos}/7)`, sellos: nuevosSellos })
        );
      }
    );
  });
});

cron.schedule('0 11 * * *', () => {
  const hace30Dias = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  db.all(
    `SELECT c.*, ce.nombre AS nombre_centro FROM clientes c JOIN centros ce ON c.centro_slug = ce.slug WHERE c.ultimo_sello <= ? AND c.notificado_30d = 0`,
    [hace30Dias],
    (err, clientes) => {
      if (!clientes) return;
      clientes.forEach((cliente) => {
        const mensaje = `Hola ${cliente.nombre}, te echamos de menos en ${cliente.nombre_centro}, mereces un descanso. Ven a cuidarte con nosotros y sigue acumulando puntos para tu tratamiento gratuito.`;
        console.log(`[AVISO 30 DÍAS] Para ${cliente.telefono}: ${mensaje}`);
        db.run(`UPDATE clientes SET notificado_30d = 1 WHERE id = ?`, [cliente.id]);
      });
    }
  );
});

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/admin.html', (req, res) => res.sendFile(path.join(__dirname, 'admin.html')));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Servidor Multi-Centro activo en puerto ${PORT}`));
