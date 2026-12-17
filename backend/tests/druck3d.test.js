const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const Portfolio = require('../src/models/Portfolio');
const Cart = require('../src/models/Cart');
const AdminDocument = require('../src/models/AdminDocument');
const ArticleNumberSequence = require('../src/models/ArticleNumberSequence');
const { resolveCategoryPrefix, buildArticleNumber } = require('../src/services/articleNumberService');
const { normalizeDruckDetails } = require('../src/services/druckDetails');
const { DOCUMENT_FAMILY_MATRIX, PRODUCT_FAMILIES, getTemplateDefinition } = require('../src/config/adminDocumentTemplates');

const druckProdukt = (extra = {}) => ({ name: 'Drachen-Figur', kategorie: 'druck3d', gramm: 45, preis: 14.9, ...extra });

test('3D-Druck-Produkte benötigen weder Seife, Aroma, Seifenform noch Verpackung', () => {
  assert.equal(new Portfolio(druckProdukt()).validateSync(), undefined);
  const soap = new Portfolio({ name: 'Seife', kategorie: 'seife', gramm: 100 }).validateSync();
  assert.ok(soap.errors.seife && soap.errors.aroma && soap.errors.seifenform && soap.errors.verpackung);
  const unknown = new Portfolio({ ...druckProdukt(), kategorie: 'drucker' }).validateSync();
  assert.ok(unknown.errors.kategorie);
});

test('3D-Druck-Angaben haben leere Standardwerte und lehnen negative Zahlen ab', () => {
  const product = new Portfolio(druckProdukt());
  assert.deepEqual(product.druckDetails.toObject(), {
    material: '', farbe: '', schichthoehe: 0, nachbearbeitung: '', temperaturbestaendigkeit: 0, nichtFuerKinder: true
  });
  const invalid = new Portfolio(druckProdukt({ druckDetails: { schichthoehe: -1 } })).validateSync();
  assert.ok(invalid.errors['druckDetails.schichthoehe']);
});

test('Formularwerte werden für die Speicherung bereinigt', () => {
  assert.deepEqual(normalizeDruckDetails({
    material: '  PETG ', farbe: ' Silk Gold', schichthoehe: '0,2', nachbearbeitung: 'geschliffen', temperaturbestaendigkeit: '75'
  }), { material: 'PETG', farbe: 'Silk Gold', schichthoehe: 0.2, nachbearbeitung: 'geschliffen', temperaturbestaendigkeit: 75, nichtFuerKinder: true });
  assert.equal(normalizeDruckDetails({ nichtFuerKinder: false }).nichtFuerKinder, false);
  assert.equal(normalizeDruckDetails({ nichtFuerKinder: 'false' }).nichtFuerKinder, false);
  assert.deepEqual(normalizeDruckDetails(undefined), { material: '', farbe: '', schichthoehe: 0, nachbearbeitung: '', temperaturbestaendigkeit: 0, nichtFuerKinder: true });
  const dirty = normalizeDruckDetails({ material: 'x'.repeat(300), schichthoehe: 'abc', temperaturbestaendigkeit: '-5' });
  assert.equal(dirty.material.length, 100);
  assert.equal(dirty.schichthoehe, 0);
  assert.equal(dirty.temperaturbestaendigkeit, 0);
});

test('3D-Druck erhält einen eigenen Artikelnummernkreis', () => {
  assert.equal(resolveCategoryPrefix('druck3d'), '3DD');
  assert.equal(buildArticleNumber('3DD', 2026, 7), '3DD-2026-000007');
});

test('Der Warenkorb akzeptiert die Kategorie 3D-Druck', () => {
  const item = { produktId: '507f1f77bcf86cd799439011', name: 'Drachen-Figur', preis: 14.9, menge: 1, gramm: 45 };
  assert.equal(new Cart({ kundeId: 'k1', artikel: [{ ...item, kategorie: 'druck3d' }] }).validateSync(), undefined);
  assert.ok(new Cart({ kundeId: 'k1', artikel: [{ ...item, kategorie: 'unbekannt' }] }).validateSync());
});

test('Die GPSR-Dokumentenmatrix führt 3D-Druck als eigene Produktgruppe', () => {
  for (const [type, status] of Object.entries(DOCUMENT_FAMILY_MATRIX)) {
    assert.ok(['pflicht', 'optional', 'entfällt'].includes(status.druck3d), `${type} ohne 3D-Druck-Status`);
  }
  assert.equal(DOCUMENT_FAMILY_MATRIX.gpsr_konformitaetsblatt.druck3d, 'pflicht');
  assert.equal(DOCUMENT_FAMILY_MATRIX.webshop_compliance_schmuck.druck3d, 'entfällt');
  assert.ok(PRODUCT_FAMILIES.gpsr.productGroups.includes('druck3d'));
  const template = getTemplateDefinition('gpsr_konformitaetsblatt');
  assert.ok(template.default_product_groups.includes('druck3d'));
  assert.ok(AdminDocument.schema.path('applicable_product_groups').caster.enumValues.includes('druck3d'));
});

test('Öffentliche Produktliste zeigt 3D-Druck mit festem Preis, ohne automatische Preisberechnung', async () => {
  const Bestand = require('../src/models/Bestand');
  const Rohseife = require('../src/models/Rohseife');
  const Verpackung = require('../src/models/Verpackung');
  const Duftoil = require('../src/models/Duftoil');
  const originals = [Portfolio.find, Bestand.find, Rohseife.find, Verpackung.find, Duftoil.find];
  const chain = (rows) => ({ sort() { return this; }, select() { return this; }, async lean() { return rows; } });
  const items = [
    { _id: '507f1f77bcf86cd799439011', name: 'Drachen-Figur', kategorie: 'druck3d', gramm: 450, preis: 14.9, aktiv: true, seife: '', verpackung: '', aroma: '', druckDetails: { material: 'PLA', farbe: 'Schwarz' } },
    { _id: '507f1f77bcf86cd799439012', name: 'Preis fehlt', kategorie: 'druck3d', gramm: 450, preis: 0, aktiv: true, seife: '', verpackung: '', aroma: '' }
  ];
  Portfolio.find = () => chain(items);
  Bestand.find = () => chain([{ artikelId: items[0]._id, menge: 3 }]);
  Rohseife.find = () => chain([]);
  Verpackung.find = () => chain([]);
  Duftoil.find = () => chain([]);
  global.portfolioCache = { data: null, timestamp: 0, ttl: 1000, lastHit: 0, hitCount: 0, version: 2 };
  const router = require('../src/routes/portfolio');
  const app = express();
  app.use('/portfolio', router);
  const server = await new Promise((resolve) => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/portfolio/with-prices`);
    assert.equal(response.status, 200);
    const { data } = await response.json();
    assert.equal(data[0].preis, 14.9);
    assert.deepEqual(data[0].druckDetails, { material: 'PLA', farbe: 'Schwarz' });
    assert.equal(data[0].bestand.verfuegbar, true);
    assert.equal(data[1].preis, 0);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    [Portfolio.find, Bestand.find, Rohseife.find, Verpackung.find, Duftoil.find] = originals;
    global.portfolioCache = { data: null, timestamp: 0 };
  }
});

test('Admin-Route speichert 3D-Druck-Produkte mit festem Preis und bereinigten Details', async () => {
  const saved = [];
  const original = {
    findOne: Portfolio.findOne, findById: Portfolio.findById, save: Portfolio.prototype.save, sequence: ArticleNumberSequence.findOneAndUpdate
  };
  Portfolio.findOne = async () => null;
  Portfolio.prototype.save = async function save() { saved.push(this); return this; };
  ArticleNumberSequence.findOneAndUpdate = async () => ({ lastValue: 3 });
  const router = require('../src/routes/admin/portfolio');
  const app = express();
  app.use(express.json());
  app.use('/portfolio', router);
  const server = await new Promise((resolve) => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
  const base = `http://127.0.0.1:${server.address().port}/portfolio`;
  try {
    const response = await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kategorie: 'druck3d', name: 'Drachen-Figur', gramm: '45', preis: '14.90', aktiv: true,
        abmessungen: { laenge: 12, breite: 8, hoehe: 20 },
        druckDetails: { material: ' PLA ', farbe: 'Schwarz', schichthoehe: '0,2', nachbearbeitung: '', temperaturbestaendigkeit: '55' }
      })
    });
    assert.equal(response.status, 201);
    const body = await response.json();
    assert.equal(body.data.kategorie, 'druck3d');
    assert.equal(body.data.article_number, `3DD-${new Date().getFullYear()}-000003`);
    assert.equal(body.data.preis, 14.9);
    assert.equal(body.data.seife, '');
    assert.deepEqual(
      { ...body.data.druckDetails, _id: undefined },
      { material: 'PLA', farbe: 'Schwarz', schichthoehe: 0.2, nachbearbeitung: '', temperaturbestaendigkeit: 55, nichtFuerKinder: true, _id: undefined }
    );
    assert.equal(saved.length, 1);

    Portfolio.findById = async () => saved[0];
    const update = await fetch(`${base}/${saved[0]._id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preis: '19,90', druckDetails: { material: 'PETG', farbe: 'Weiß', temperaturbestaendigkeit: '70' } })
    });
    assert.equal(update.status, 200);
    assert.equal(saved[0].druckDetails.material, 'PETG');
    assert.equal(saved[0].druckDetails.temperaturbestaendigkeit, 70);
    assert.equal(saved[0].druckDetails.schichthoehe, 0);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    Portfolio.findOne = original.findOne;
    Portfolio.findById = original.findById;
    Portfolio.prototype.save = original.save;
    ArticleNumberSequence.findOneAndUpdate = original.sequence;
  }
});
