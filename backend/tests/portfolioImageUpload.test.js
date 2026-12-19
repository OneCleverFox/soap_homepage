const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const Portfolio = require('../src/models/Portfolio');

const startServer = async () => {
  const app = express();
  app.use('/portfolio', require('../src/routes/admin/portfolio'));
  const server = await new Promise((resolve) => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
  return { server, base: `http://127.0.0.1:${server.address().port}/portfolio` };
};

const imageForm = (bytes) => {
  const form = new FormData();
  form.append('image', new Blob([Buffer.alloc(bytes, 1)], { type: 'image/jpeg' }), 'foto.jpg');
  form.append('isHauptbild', 'false');
  return form;
};

test('Zu großes Handyfoto liefert eine verständliche Meldung statt eines Serverfehlers', async () => {
  const { server, base } = await startServer();
  try {
    const response = await fetch(`${base}/507f1f77bcf86cd799439011/upload-image`, { method: 'POST', body: imageForm(11 * 1024 * 1024) });
    assert.equal(response.status, 413);
    assert.match((await response.json()).message, /größer als 10 MB/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Überschreiten die Bilder die Datenbankgrenze je Produkt, gibt es einen klaren Hinweis', async () => {
  const original = Portfolio.findById;
  Portfolio.findById = async () => ({
    bilder: { galerie: [] },
    save: async () => { throw new Error('BSONObjectTooLarge: object to insert too large'); }
  });
  const { server, base } = await startServer();
  try {
    const response = await fetch(`${base}/507f1f77bcf86cd799439011/upload-image`, { method: 'POST', body: imageForm(1024) });
    assert.equal(response.status, 413);
    assert.match((await response.json()).message, /zusammen zu groß/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    Portfolio.findById = original;
  }
});
