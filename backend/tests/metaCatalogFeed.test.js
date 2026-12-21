const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const Portfolio = require('../src/models/Portfolio');
const Bestand = require('../src/models/Bestand');
const { FEED_COLUMNS, buildMetaFeedRows, toCsv } = require('../src/services/metaCatalogFeed');

const options = { shopUrl: 'https://shop.example/', apiUrl: 'https://api.example', brand: 'Glücksmomente Manufaktur', now: new Date('2026-12-17T10:00:00Z') };
const product = (extra = {}) => ({
  _id: 'p1', name: 'Drachen-Figur', kategorie: 'druck3d', preis: 14.9, aktiv: true,
  beschreibung: { kurz: '<b>Handgedruckter</b> Drache\naus PLA' },
  bilder: { hauptbildData: { contentType: 'image/jpeg' }, galerie: [{ contentType: 'image/jpeg' }, { contentType: 'image/png' }] },
  ...extra
});

test('Aktive Produkte werden mit Pflichtfeldern, Bestand und Bild-URLs für Meta aufbereitet', () => {
  const { rows, skipped } = buildMetaFeedRows([product()], new Map([['p1', 3]]), options);
  assert.deepEqual(skipped, []);
  assert.deepEqual(rows[0], {
    id: 'p1',
    title: 'Drachen-Figur',
    description: 'Handgedruckter Drache aus PLA',
    availability: 'in stock',
    condition: 'new',
    price: '14.90 EUR',
    link: 'https://shop.example/products/p1',
    image_link: 'https://api.example/api/portfolio/p1/hauptbild.jpg',
    additional_image_link: 'https://api.example/api/portfolio/p1/galerie/0.jpg,https://api.example/api/portfolio/p1/galerie/1.jpg',
    brand: 'Glücksmomente Manufaktur',
    sale_price: '',
    sale_price_effective_date: '',
    product_type: '3D-Druck',
    quantity_to_sell_on_facebook: '3',
    custom_label_0: '3D-Druck',
    custom_label_1: ''
  });
});

test('Inaktive Produkte fehlen, ohne Preis oder Bild werden sie übersprungen, ohne Bestand sind sie ausverkauft', () => {
  const { rows, skipped } = buildMetaFeedRows([
    product({ _id: 'inaktiv', aktiv: false }),
    product({ _id: 'ohnePreis', preis: 0 }),
    product({ _id: 'ohneBild', bilder: {} }),
    product({ _id: 'leer', beschreibung: {}, kategorie: 'seife', name: 'Lavendel' })
  ], new Map(), options);
  assert.deepEqual(rows.map((row) => row.id), ['leer']);
  assert.deepEqual(skipped.map((item) => item.reason), ['Kein Preis', 'Kein Hauptbild']);
  assert.equal(rows[0].availability, 'out of stock');
  assert.equal(rows[0].quantity_to_sell_on_facebook, '0');
  assert.match(rows[0].description, /Lavendel – handgemachtes Produkt \(Seife\)/);
});

test('Ein laufender Sale erscheint als sale_price mit Zeitraum', () => {
  const sale = { isOnSale: true, discountPercent: 20, startsAt: '2026-12-01T00:00:00Z', endsAt: '2026-12-31T23:00:00Z' };
  const { rows } = buildMetaFeedRows([product({ preis: 20, sale })], new Map([['p1', 1]]), options);
  assert.equal(rows[0].price, '20.00 EUR');
  assert.equal(rows[0].sale_price, '16.00 EUR');
  assert.equal(rows[0].sale_price_effective_date, '2026-12-01T00:00+00:00/2026-12-31T23:00+00:00');
  assert.equal(rows[0].custom_label_1, 'Sale');
  const expired = buildMetaFeedRows([product({ preis: 20, sale: { ...sale, endsAt: '2026-12-02T00:00:00Z' } })], new Map(), options);
  assert.equal(expired.rows[0].sale_price, '');
  assert.equal(expired.rows[0].custom_label_1, '');
});

test('Plotterarbeit ohne Preis („auf Anfrage“) geht mit 0.00 EUR in den Feed', () => {
  const { rows, skipped } = buildMetaFeedRows([product({ _id: 'plt', kategorie: 'plotter', preis: 0 })], new Map(), options);
  assert.deepEqual(skipped, []);
  assert.equal(rows[0].price, '0.00 EUR');
  assert.equal(rows[0].sale_price, '');
});

test('Sale ohne Start/Ende hat bei jedem Feed-Abruf denselben Zeitraum, damit Meta die Artikel nicht ständig neu prüft', () => {
  const ohneDaten = buildMetaFeedRows([product({ preis: 20, sale: { isOnSale: true, discountPercent: 20 } })], new Map(), options);
  assert.equal(ohneDaten.rows[0].sale_price, '16.00 EUR');
  assert.equal(ohneDaten.rows[0].sale_price_effective_date, '');
  const nurEnde = () => buildMetaFeedRows([product({ preis: 20, sale: { isOnSale: true, discountPercent: 20, endsAt: '2027-01-06T19:00:00Z' } })], new Map(), options).rows[0];
  assert.equal(nurEnde().sale_price_effective_date, '2000-01-01T00:00+00:00/2027-01-06T19:00+00:00');
  assert.equal(nurEnde().sale_price_effective_date, nurEnde().sale_price_effective_date);
});

test('Ein bei mehreren Produkten identisches Galeriebild (z. B. Gewährleistungs-Hinweis) geht nicht in den Feed', () => {
  const hinweis = '128330:QR-Hinweis';
  const mitHinweis = (id, eigenesBild) => product({
    _id: id,
    bilder: { hauptbildData: { contentType: 'image/png' }, galerie: [{ contentType: 'image/png' }, { contentType: 'image/png' }] },
    galerieFingerprints: [eigenesBild, hinweis]
  });
  const { rows } = buildMetaFeedRows(
    [mitHinweis('a', '5000:a'), mitHinweis('b', '6000:b'), mitHinweis('c', '0:')],
    new Map(),
    options
  );
  assert.equal(rows[0].additional_image_link, 'https://api.example/api/portfolio/a/galerie/0.jpg');
  assert.equal(rows[1].additional_image_link, 'https://api.example/api/portfolio/b/galerie/0.jpg');
  assert.equal(rows[2].additional_image_link, '');
});

test('CSV enthält die Kopfzeile und maskiert Anführungszeichen und Kommas', () => {
  const csv = toCsv([{ id: 'x', title: 'Herz "groß", rot' }]);
  const [header, line] = csv.trim().split('\n');
  assert.equal(header, FEED_COLUMNS.join(','));
  assert.ok(line.startsWith('"x","Herz ""groß"", rot",'));
  assert.equal(line.split('","').length, FEED_COLUMNS.length);
});

test('Feed-Route liefert CSV, nutzt die Proxy-URL und prüft einen gesetzten Schlüssel', async () => {
  const originals = { find: Portfolio.find, bestand: Bestand.find, token: process.env.META_FEED_TOKEN, shop: process.env.META_FEED_SHOP_URL };
  const chain = (rows) => ({ select() { return this; }, sort() { return this; }, async lean() { return rows; } });
  Portfolio.find = (filter) => { assert.deepEqual(filter, { aktiv: true, kategorie: { $nin: ['seife', null] } }); return chain([product()]); };
  Bestand.find = () => chain([{ artikelId: 'p1', menge: 2 }]);
  process.env.META_FEED_SHOP_URL = 'https://shop.example';
  process.env.META_FEED_TOKEN = 'geheim';
  const app = express();
  app.use('/api/feeds', require('../src/routes/feeds'));
  const server = await new Promise((resolve) => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
  const url = `http://127.0.0.1:${server.address().port}/api/feeds/meta-katalog.csv`;
  try {
    assert.equal((await fetch(url)).status, 403);
    assert.equal((await fetch(`${url}?token=falsch`)).status, 403);
    const response = await fetch(`${url}?token=geheim`, { headers: { 'X-Forwarded-Proto': 'https' } });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/csv/);
    assert.equal(response.headers.get('x-feed-products'), '1');
    const body = await response.text();
    assert.match(body, /"https:\/\/127\.0\.0\.1:\d+\/api\/portfolio\/p1\/hauptbild\.jpg"/);
    assert.match(body, /"https:\/\/shop\.example\/products\/p1"/);
    assert.match(body, /"in stock"/);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    Portfolio.find = originals.find;
    Bestand.find = originals.bestand;
    if (originals.token === undefined) delete process.env.META_FEED_TOKEN; else process.env.META_FEED_TOKEN = originals.token;
    if (originals.shop === undefined) delete process.env.META_FEED_SHOP_URL; else process.env.META_FEED_SHOP_URL = originals.shop;
  }
});
