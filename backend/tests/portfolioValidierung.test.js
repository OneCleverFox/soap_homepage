const test = require('node:test');
const assert = require('node:assert/strict');
const Portfolio = require('../src/models/Portfolio');
const { validierungsAntwort } = require('../src/services/portfolioValidierung');

const fehlerVon = (daten) => new Portfolio(daten).validate().then(() => null, (error) => error);

test('Fehlendes Gewicht wird als verständliche deutsche Meldung zurückgegeben statt „Cast to Number failed“', async () => {
  const fehler = await fehlerVon({ kategorie: 'druck3d', article_number: '3DD-2026-000001', name: 'Drache', preis: 12, gramm: Number.NaN });

  const antwort = validierungsAntwort(fehler);

  assert.equal(antwort.success, false);
  assert.equal(antwort.message, 'Bitte prüfen: Gewicht (g) fehlt oder ist ungültig');
});

test('Deko-Unikate dürfen ohne Gewicht angelegt werden, andere Kategorien nicht', async () => {
  assert.equal(await fehlerVon({ kategorie: 'deko', article_number: 'DEK-2026-000001', name: 'Holzstern', preis: 12 }), null);
  const fehler = await fehlerVon({ kategorie: 'werkstuck', article_number: 'WER-2026-000001', name: 'Schale', preis: 12 });
  assert.deepEqual(validierungsAntwort(fehler).errors, ['Gewicht (g) fehlt oder ist ungültig']);
});
