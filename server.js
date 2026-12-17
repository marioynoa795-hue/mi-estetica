const express = require('express');
const { createClient } = require('@libsql/client');
const cron = require('node-cron');
const path = require('path');

const app = express();
app.use(express.json());
// Solo se publican estos archivos (antes se publicaba TODA la carpeta, incluido server.js y la base de datos)
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/index.html', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/admin.html', (req, res) => res.sendFile(path.join(__dirname, 'admin.html')));
app.get('/manifest.json', (req, res) => res.sendFile(path.join(__dirname, 'manifest.json')));

const CLAVE_MAESTRA = process.env.CLAVE_MAESTRA || 'admin2026';

const db = createClient({
  url: process.env.TURSO_DATABASE_URL || 'file:estetica.db',
  authToken: process.env.TURSO_AUTH_TOKEN
});

async function initDB() {
  await db.execute(`CREATE TABLE IF NOT EXISTS centros (
    slug TEXT PRIMARY KEY,
    nombre TEXT,
    url_google TEXT,
    premio TEXT,
    pin TEXT
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS clientes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    centro_slug TEXT,
    nombre TEXT,
    telefono TEXT,
    sellos INTEGER DEFAULT 0,
    ultimo_sello TEXT DEFAULT CURRENT_TIMESTAMP,
    notificado_30d INTEGER DEFAULT 0,
    UNIQUE(centro_slug, telefono)
  )`);

  // Columna nueva para el enlace de redes sociales (si ya existe, se ignora el error)
  try {
    await db.execute(`ALTER TABLE centros ADD COLUMN url_redes TEXT`);
  } catch (e) { /* ya existe */ }
}

initDB().catch(console.error);

app.post('/api/superadmin/crear-centro', async (req, res) => {
  const { claveMaestra, slug, nombre, urlGoogle, urlRedes, premio, pin } = req.body;
  if (claveMaestra !== CLAVE_MAESTRA) {
    return res.status(403).json({ error: 'Contraseña maestra incorrecta.' });
  }
  const slugLimpio = slug.toLowerCase().trim().replace(/[^a-z0-9-]/g, '-');
  try {
    await db.execute({
      sql: `INSERT OR REPLACE INTO centros (slug, nombre, url_google, premio, pin, url_redes) VALUES (?, ?, ?, ?, ?, ?)`,
      args: [slugLimpio, nombre, urlGoogle, premio, pin, urlRedes || '']
    });
    res.json({ mensaje: 'Centro guardado correctamente en la nube.', slug: slugLimpio });
  } catch (err) {
    res.status(500).json({ error: 'Error al guardar el centro.' });
  }
});

app.get('/api/centro/:slug', async (req, res) => {
  try {
    const result = await db.execute({
      sql: `SELECT slug, nombre, url_google, url_redes, premio FROM centros WHERE slug = ?`,
      args: [req.params.slug]
    });
    if (result.rows.length === 0) return res.status(404).json({ error: 'Centro no encontrado' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Error al consultar el centro.' });
  }
});

app.post('/api/registrar', async (req, res) => {
  const { centroSlug, nombre, telefono } = req.body;
  try {
    await db.execute({
      sql: `INSERT INTO clientes (centro_slug, nombre, telefono, sellos, ultimo_sello) VALUES (?, ?, ?, 1, datetime('now'))`,
      args: [centroSlug, nombre, telefono]
    });
    res.json({ nombre, telefono, sellos: 1 });
  } catch (err) {
    res.status(400).json({ error: 'Este teléfono ya tiene tarjeta en este centro.' });
  }
});

app.get('/api/tarjeta/:centroSlug/:telefono', async (req, res) => {
  try {
    const result = await db.execute({
      sql: `SELECT * FROM clientes WHERE centro_slug = ? AND telefono = ?`,
      args: [req.params.centroSlug, req.params.telefono]
    });
    if (result.rows.length === 0) return res.status(404).json({ error: 'Tarjeta no encontrada' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Error al consultar tarjeta.' });
  }
});

app.post('/api/sellar', async (req, res) => {
  const { centroSlug, telefono, pinAdmin } = req.body;
  try {
    const centroRes = await db.execute({
      sql: `SELECT pin FROM centros WHERE slug = ?`,
      args: [centroSlug]
    });
    if (centroRes.rows.length === 0 || centroRes.rows[0].pin !== pinAdmin) {
      return res.status(403).json({ error: 'PIN del centro incorrecto.' });
    }

    const clienteRes = await db.execute({
      sql: `SELECT sellos FROM clientes WHERE centro_slug = ? AND telefono = ?`,
      args: [centroSlug, telefono]
    });
    if (clienteRes.rows.length === 0) {
      return res.status(404).json({ error: 'Clienta no encontrada en este centro.' });
    }

    const sellosActuales = Number(clienteRes.rows[0].sellos);
    const nuevosSellos = sellosActuales >= 7 ? 1 : sellosActuales + 1;

    await db.execute({
      sql: `UPDATE clientes SET sellos = ?, ultimo_sello = datetime('now'), notificado_30d = 0 WHERE centro_slug = ? AND telefono = ?`,
      args: [nuevosSellos, centroSlug, telefono]
    });
    res.json({ mensaje: 'Sello añadido con éxito', sellos: nuevosSellos });
  } catch (err) {
    res.status(500).json({ error: 'Error al añadir sello.' });
  }
});

cron.schedule('0 11 * * *', async () => {
  try {
    const result = await db.execute(
      `SELECT c.nombre AS cliente_nombre, c.telefono, c.id, ce.nombre AS centro_nombre
       FROM clientes c
       JOIN centros ce ON c.centro_slug = ce.slug
       WHERE c.ultimo_sello <= datetime('now', '-30 days') AND c.notificado_30d = 0`
    );
    for (const row of result.rows) {
      const mensaje = `Hola ${row.cliente_nombre}, te echamos de menos en ${row.centro_nombre}, mereces un descanso. Ven a cuidarte con nosotros y sigue acumulando puntos para tu tratamiento gratuito.`;
      console.log(`AVISO 30 DIAS [${row.centro_nombre}] -> ${row.telefono}: ${mensaje}`);
      await db.execute({
        sql: `UPDATE clientes SET notificado_30d = 1 WHERE id = ?`,
        args: [row.id]
      });
    }
  } catch (err) {
    console.error('Error en tarea de 30 dias:', err);
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Servidor Multi-centro con Turso activo en puerto ${PORT}`));
