const test = require('node:test');
const assert = require('node:assert/strict');
const { berechneNachproduktion, berechneEinkaufsliste, erstelleAufgaben } = require('../src/services/dashboardAufgaben');

const TAG = 24 * 60 * 60 * 1000;

test('Nachproduktion: Zuordnung über ID/Artikelnummer/Name, ausverkaufte Produkte zuerst, Vorschlag für zwei Monate Reichweite', () => {
  const produkte = [
    { _id: 'a', name: 'Engel Anhänger', kategorie: 'druck3d' },
    { _id: 'b', name: 'Stabkerzenständer (zylindrisch)', kategorie: 'werkstuck', article_number: 'WER-1' },
    { _id: 'c', name: 'Dekoteller', kategorie: 'werkstuck' },
    { _id: 'd', name: 'Ladenhüter', kategorie: 'deko' },
    { _id: 'e', name: 'Lavendelseife', kategorie: 'seife' }
  ];
  const bestaende = [
    { artikelId: 'a', menge: 0, mindestbestand: 2 },
    { artikelId: 'b', menge: 1, mindestbestand: 2 },
    { artikelId: 'c', menge: 40, mindestbestand: 2 },
    { artikelId: 'd', menge: 0 }
  ];
  const verkaeufe = [
    { productId: 'a', name: 'Engel (alter Name)', menge: 9, letzterVerkauf: new Date('2026-11-01') },
    { productId: null, sku: 'wer-1', name: 'Stabkerzenständer zylindrisch', menge: 12 },
    { productId: null, name: 'stabkerzenständer (zylindrisch) ', menge: 6 },
    { productId: null, name: 'Dekoteller', menge: 3 },
    { productId: 'e', name: 'Lavendelseife', menge: 50 },
    { productId: null, name: 'Versandkosten', menge: 4 }
  ];

  const liste = berechneNachproduktion(produkte, bestaende, verkaeufe);

  assert.deepEqual(liste.map((p) => [p.name, p.dringlichkeit, p.verkauft, p.vorschlag]), [
    ['Engel Anhänger', 'ausverkauft', 9, 2],
    ['Stabkerzenständer (zylindrisch)', 'knapp', 18, 2],
    ['Dekoteller', 'ok', 3, 0]
  ]);
  assert.equal(liste[1].reichweiteTage, 20);
});

test('Einkaufsliste: nur Materialien mit Mindestbestand, leere zuerst, Vorschlag bis Maximal- bzw. doppeltem Mindestbestand', () => {
  const liste = berechneEinkaufsliste([
    { typ: 'Gießwerkstoff', bezeichnung: 'Profiplast 200', bestand: 800, mindestbestand: 1000, maximalbestand: 4500, einheit: 'g' },
    { typ: 'Verpackung', bezeichnung: 'Geschenkbox', bestand: 0, mindestbestand: 5, einheit: 'Stück' },
    { typ: 'Verpackung', bezeichnung: 'Ohne Mindestbestand', bestand: 0, mindestbestand: 0 },
    { typ: 'Verpackung', bezeichnung: 'Genug da', bestand: 20, mindestbestand: 5 }
  ]);

  assert.deepEqual(liste.map((m) => [m.bezeichnung, m.vorschlag, m.leer]), [
    ['Geschenkbox', 10, true],
    ['Profiplast 200', 3700, false]
  ]);
});

test('Aufgaben werden nach Priorität sortiert und ältere Bestellungen/Anfragen hochgestuft', () => {
  const jetzt = Date.UTC(2026, 11, 20);
  const aufgaben = erstelleAufgaben({
    bestellungen: {
      zuVersenden: { anzahl: 1, aeltestes: new Date(jetzt - 1 * TAG) },
      neu: { anzahl: 2, aeltestes: new Date(jetzt - 3 * TAG) }
    },
    anfragen: { anzahl: 1, aeltestes: new Date(jetzt) },
    rechnungen: { ueberfaellig: 0, entwuerfe: 2 },
    geschaeftsjahr: { vorjahr: 2025, vorjahrAbgeschlossen: false },
    nachproduktion: [
      { name: 'A', dringlichkeit: 'ausverkauft', bestand: 0 },
      { name: 'B', dringlichkeit: 'knapp', bestand: 1 },
      { name: 'C', dringlichkeit: 'bald', bestand: 5 }
    ],
    einkaufsliste: [{ bezeichnung: 'Profiplast 200', leer: false }],
    sumupAenderungen: 0
  }, jetzt);

  assert.deepEqual(aufgaben.map((a) => [a.id, a.prioritaet]), [
    ['versenden', 'hoch'],
    ['neu', 'hoch'],
    ['bestseller-ausverkauft', 'hoch'],
    ['anfragen', 'mittel'],
    ['bestseller-knapp', 'mittel'],
    ['einkauf', 'mittel'],
    ['jahresabschluss', 'mittel'],
    ['entwuerfe', 'niedrig']
  ]);
  assert.match(aufgaben.find((a) => a.id === 'jahresabschluss').titel, /2025/);
  assert.equal(aufgaben.find((a) => a.id === 'bestseller-knapp').details, 'B (1 Stk.)');
});

test('Keine Aufgaben, wenn alles erledigt ist', () => {
  assert.deepEqual(erstelleAufgaben({ geschaeftsjahr: { vorjahr: 2025, vorjahrAbgeschlossen: true } }), []);
});
