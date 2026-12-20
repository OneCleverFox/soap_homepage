const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const Portfolio = require('../src/models/Portfolio');
const Cart = require('../src/models/Cart');
const ArticleNumberSequence = require('../src/models/ArticleNumberSequence');
const { resolveCategoryPrefix } = require('../src/services/articleNumberService');
const { normalizeBildDetails } = require('../src/services/bildDetails');
const { DOCUMENT_FAMILY_MATRIX } = require('../src/config/adminDocumentTemplates');

test('Bilder brauchen keine Seifenfelder und kein Gewicht, haben einen eigenen Nummernkreis und dieselben Pflichtdokumente wie Deko', () => {
  assert.equal(new Portfolio({ name: 'Mohnfeld', kategorie: 'bilder', preis: 89 }).validateSync(), undefined);
  assert.equal(resolveCategoryPrefix('bilder'), 'BLD');
  const item = { produktId: '507f1f77bcf86cd799439011', name: 'Mohnfeld', preis: 89, menge: 1, gramm: 0, kategorie: 'bilder' };
  assert.equal(new Cart({ kundeId: 'k1', artikel: [item] }).validateSync(), undefined);
  for (const [type, status] of Object.entries(DOCUMENT_FAMILY_MATRIX)) {
    assert.equal(status.bilder, status.deko, `${type}: Bilder wie Deko`);
  }
});

test('Ein Bild lässt sich erst nach Bestätigung der Motivrechte aktiv schalten', async () => {
  const fehler = await new Portfolio({ name: 'Mohnfeld', kategorie: 'bilder', preis: 89, aktiv: true }).validate().catch((error) => error);
  assert.match(fehler.errors['bildDetails.rechteBestaetigt'].message, /Urheber- und Nutzungsrechte/);
  const bestaetigt = new Portfolio({ name: 'Mohnfeld', kategorie: 'bilder', preis: 89, aktiv: true, bildDetails: { rechteBestaetigt: true } });
  assert.equal(await bestaetigt.validate(), undefined);
  assert.equal(await new Portfolio({ name: 'Entwurf', kategorie: 'bilder', preis: 89, aktiv: false }).validate(), undefined);
});

test('Rahmen/Glas nur bei gerahmten Bildern, Auflage nur bei Drucken', () => {
  assert.deepEqual(normalizeBildDetails({
    bildart: 'druck', technik: ' Fine-Art-Druck ', untergrund: 'Hahnemühle Papier', motiv: 'Mohnfeld', auflage: '1/20', entstehungsjahr: '2026',
    signiert: 'true', gerahmt: true, rahmen: 'Eiche natur', mitGlas: true, aufhaengung: 'Zackenaufhänger', rechteBestaetigt: true
  }), {
    bildart: 'druck', technik: 'Fine-Art-Druck', untergrund: 'Hahnemühle Papier', motiv: 'Mohnfeld', auflage: '1/20', entstehungsjahr: 2026,
    signiert: true, gerahmt: true, rahmen: 'Eiche natur', mitGlas: true, aufhaengung: 'Zackenaufhänger', rechteBestaetigt: true
  });
  const original = normalizeBildDetails({ bildart: 'original', auflage: '1/20', gerahmt: false, rahmen: 'Eiche', mitGlas: true, entstehungsjahr: 'abc' });
  assert.equal(original.auflage, '');
  assert.equal(original.rahmen, '');
  assert.equal(original.mitGlas, false);
  assert.equal(original.entstehungsjahr, null);
  assert.equal(normalizeBildDetails(undefined).bildart, 'original');
});

test('Admin-Route speichert Bilder mit festem Preis und verweigert das Aktivschalten ohne Rechtebestätigung', async () => {
  const saved = [];
  const original = { findOne: Portfolio.findOne, save: Portfolio.prototype.save, sequence: ArticleNumberSequence.findOneAndUpdate };
  Portfolio.findOne = async () => null;
  Portfolio.prototype.save = async function save() { await this.validate(); saved.push(this); return this; };
  ArticleNumberSequence.findOneAndUpdate = async () => ({ lastValue: 1 });
  const app = express();
  app.use(express.json());
  app.use('/portfolio', require('../src/routes/admin/portfolio'));
  const server = await new Promise((resolve) => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
  const base = `http://127.0.0.1:${server.address().port}/portfolio`;
  const anlegen = (bildDetails) => fetch(base, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kategorie: 'bilder', name: 'Mohnfeld', preis: '89', aktiv: true, bildDetails })
  });
  try {
    const abgelehnt = await anlegen({ bildart: 'original', technik: 'Acryl' });
    assert.equal(abgelehnt.status, 400);
    assert.match((await abgelehnt.json()).message, /Urheber- und Nutzungsrechte/);

    const response = await anlegen({ bildart: 'original', technik: 'Acryl', untergrund: 'Leinwand auf Keilrahmen', rechteBestaetigt: true });
    assert.equal(response.status, 201);
    const { data } = await response.json();
    assert.equal(data.article_number, `BLD-${new Date().getFullYear()}-000001`);
    assert.equal(data.preis, 89);
    assert.equal(data.gramm, undefined);
    assert.equal(data.bildDetails.technik, 'Acryl');
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    Portfolio.findOne = original.findOne;
    Portfolio.prototype.save = original.save;
    ArticleNumberSequence.findOneAndUpdate = original.sequence;
  }
});
