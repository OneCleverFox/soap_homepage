const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const Portfolio = require('../src/models/Portfolio');
const Cart = require('../src/models/Cart');
const ArticleNumberSequence = require('../src/models/ArticleNumberSequence');
const { resolveCategoryPrefix } = require('../src/services/articleNumberService');
const { normalizeDekoDetails } = require('../src/services/dekoDetails');
const { DOCUMENT_FAMILY_MATRIX } = require('../src/config/adminDocumentTemplates');

test('Deko-Unikate brauchen keine Seifenfelder und haben einen eigenen Nummernkreis', () => {
  assert.equal(new Portfolio({ name: 'Holzstern', kategorie: 'deko', gramm: 120, preis: 12 }).validateSync(), undefined);
  assert.equal(resolveCategoryPrefix('deko'), 'DEK');
  const item = { produktId: '507f1f77bcf86cd799439011', name: 'Holzstern', preis: 12, menge: 1, gramm: 120, kategorie: 'deko' };
  assert.equal(new Cart({ kundeId: 'k1', artikel: [item] }).validateSync(), undefined);
  for (const [type, status] of Object.entries(DOCUMENT_FAMILY_MATRIX)) {
    assert.equal(status.deko, status.druck3d, `${type}: Deko wie 3D-Druck`);
  }
});

test('Batterieangaben werden nur mit Lichterkette gespeichert', () => {
  assert.deepEqual(normalizeDekoDetails({
    material: ' Holz ', farbe: 'Natur', mitBeleuchtung: true, beleuchtung: ' LED-Lichterkette, warmweiß ', batterietyp: '2 × AA', batterienEnthalten: 'true'
  }), { material: 'Holz', farbe: 'Natur', mitBeleuchtung: true, beleuchtung: 'LED-Lichterkette, warmweiß', batterietyp: '2 × AA', batterienEnthalten: true });
  assert.deepEqual(normalizeDekoDetails({ material: 'Holz', mitBeleuchtung: false, beleuchtung: 'LED', batterietyp: 'AA', batterienEnthalten: true }),
    { material: 'Holz', farbe: '', mitBeleuchtung: false, beleuchtung: '', batterietyp: '', batterienEnthalten: false });
  assert.equal(normalizeDekoDetails(undefined).mitBeleuchtung, false);
});

test('Admin-Route speichert Deko-Unikate mit festem Endpreis und Lichterketten-Angaben', async () => {
  const saved = [];
  const original = { findOne: Portfolio.findOne, findById: Portfolio.findById, save: Portfolio.prototype.save, sequence: ArticleNumberSequence.findOneAndUpdate };
  Portfolio.findOne = async () => null;
  Portfolio.prototype.save = async function save() { saved.push(this); return this; };
  ArticleNumberSequence.findOneAndUpdate = async () => ({ lastValue: 1 });
  const app = express();
  app.use(express.json());
  app.use('/portfolio', require('../src/routes/admin/portfolio'));
  const server = await new Promise((resolve) => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
  const base = `http://127.0.0.1:${server.address().port}/portfolio`;
  try {
    const response = await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kategorie: 'deko', name: 'Holzstern mit Licht', gramm: '120', preis: '24.90', aktiv: true,
        dekoDetails: { material: 'Holz', farbe: 'Natur', mitBeleuchtung: true, beleuchtung: 'LED-Lichterkette', batterietyp: '2 × AA', batterienEnthalten: false }
      })
    });
    assert.equal(response.status, 201);
    const { data } = await response.json();
    assert.equal(data.article_number, `DEK-${new Date().getFullYear()}-000001`);
    assert.equal(data.preis, 24.9);
    assert.equal(data.dekoDetails.mitBeleuchtung, true);
    assert.equal(data.dekoDetails.batterietyp, '2 × AA');

    Portfolio.findById = async () => saved[0];
    const update = await fetch(`${base}/${saved[0]._id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preis: '19,90', dekoDetails: { material: 'Holz', mitBeleuchtung: false, batterietyp: '2 × AA' } })
    });
    assert.equal(update.status, 200);
    assert.equal(saved[0].dekoDetails.mitBeleuchtung, false);
    assert.equal(saved[0].dekoDetails.batterietyp, '');
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    Portfolio.findOne = original.findOne;
    Portfolio.findById = original.findById;
    Portfolio.prototype.save = original.save;
    ArticleNumberSequence.findOneAndUpdate = original.sequence;
  }
});
