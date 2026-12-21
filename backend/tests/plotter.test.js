const test = require('node:test');
const assert = require('node:assert/strict');
const Portfolio = require('../src/models/Portfolio');
const Cart = require('../src/models/Cart');
const { resolveCategoryPrefix } = require('../src/services/articleNumberService');
const { DOCUMENT_FAMILY_MATRIX } = require('../src/config/adminDocumentTemplates');

test('Plotterarbeiten brauchen nur Name und Preis, haben einen eigenen Nummernkreis und dieselben Pflichtdokumente wie Bilder', () => {
  assert.equal(new Portfolio({ name: 'Mandala A3', kategorie: 'plotter', preis: 45 }).validateSync(), undefined);
  assert.equal(resolveCategoryPrefix('plotter'), 'PLT');
  const item = { produktId: '507f1f77bcf86cd799439011', name: 'Mandala A3', preis: 45, menge: 1, gramm: 0, kategorie: 'plotter' };
  assert.equal(new Cart({ kundeId: 'k1', artikel: [item] }).validateSync(), undefined);
  for (const [type, status] of Object.entries(DOCUMENT_FAMILY_MATRIX)) {
    assert.equal(status.plotter, status.bilder, `${type}: Plotter wie Bilder`);
  }
});
