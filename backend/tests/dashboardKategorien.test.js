const test = require('node:test');
const assert = require('node:assert/strict');
const { berechneKategorienUebersicht } = require('../src/routes/dashboard');

test('Kategorien-Übersicht zählt Bestand und Verkäufe je Kategorie – auch für deaktivierte Produkte', () => {
  const aktiv = [
    { _id: 'a', name: 'Lesezeichen Herz', kategorie: 'druck3d' },
    { _id: 'b', name: 'Holzstern', kategorie: 'deko' },
    { _id: 'c', name: 'Herzschale', kategorie: 'werkstuck' }
  ];
  const alle = [...aktiv, { _id: 'd', name: 'Alte Kette', kategorie: 'schmuck' }];
  const bestaende = [{ artikelId: 'a', menge: 9 }, { artikelId: 'b', menge: 0 }, { artikelId: 'c', menge: 6 }];
  const verkaeufe = [
    { _id: 'Lesezeichen Herz', verkaufteMenge: 3, verkaufsWert: 12 },
    { _id: 'lesezeichen herz ', verkaufteMenge: 1, verkaufsWert: 4 },
    { _id: 'Alte Kette', verkaufteMenge: 2, verkaufsWert: 30 },
    { _id: 'Versandkosten', verkaufteMenge: 1, verkaufsWert: 4.9 }
  ];
  const zeilen = Object.fromEntries(berechneKategorienUebersicht(aktiv, alle, bestaende, verkaeufe).map((z) => [z.kategorie, z]));

  assert.deepEqual(zeilen.druck3d, { kategorie: 'druck3d', label: '3D-Druck', produkteAktiv: 1, produkteAufLager: 1, bestandStueck: 9, verkauftStueck: 4, umsatz: 16 });
  assert.equal(zeilen.deko.produkteAufLager, 0);
  assert.equal(zeilen.schmuck.produkteAktiv, 0);
  assert.equal(zeilen.schmuck.verkauftStueck, 2);
  assert.equal(zeilen.sonstige.label, 'Sonstige Positionen');
  assert.equal(zeilen.seife, undefined);
});
