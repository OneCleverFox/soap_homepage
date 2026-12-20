const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const Portfolio = require('../src/models/Portfolio');
const SumupExportState = require('../src/models/SumupExportState');
const { buildSumupRows, diffAgainstSnapshot, toSumupCsv, snapshotOf } = require('../src/services/sumupExport');

const produkt = (extra = {}) => ({
  _id: 'p1', name: 'Holzstern', preis: 20, kategorie: 'deko', article_number: 'DEK-2026-000001', aktiv: true, beschreibung: { kurz: 'Stern' }, gramm: 120, ...extra
});

test('SumUp-Zeile enthält den aktuellen Kundenpreis, bei laufendem Sale den reduzierten', () => {
  const [normal] = buildSumupRows([produkt()]);
  assert.deepEqual(normal.cells, ['Holzstern', '20.00', '0', 'DEK-2026-000001', '', 'Deko-Unikat', 'Stern | 120g']);
  const [sale] = buildSumupRows([produkt({ sale: { isOnSale: true, discountPercent: 25 } })]);
  assert.equal(sale.cells[1], '15.00');
  assert.notEqual(sale.signature, normal.signature);
});

test('Änderungsvergleich erkennt neue, geänderte und gelöschte Produkte', () => {
  const vorher = snapshotOf(buildSumupRows([produkt(), produkt({ _id: 'p2', name: 'Alt' })]));
  const jetzt = buildSumupRows([produkt({ preis: 22 }), produkt({ _id: 'p3', name: 'Neu' })]);
  const { neu, geaendert, entfernt } = diffAgainstSnapshot(jetzt, vorher);
  assert.deepEqual(neu.map((row) => row.name), ['Neu']);
  assert.deepEqual(geaendert.map((row) => row.cells[1]), ['22.00']);
  assert.deepEqual(entfernt, ['p2']);
  assert.ok(toSumupCsv(geaendert).startsWith('\uFEFF"Name","Price","Tax","SKU","Barcode","Category","Description"\r\n"Holzstern","22.00"'));
});

test('Export „nur Änderungen“ liefert beim zweiten Mal nur geänderte Produkte und merkt sich den Stand', async () => {
  const original = { find: Portfolio.find, findOne: SumupExportState.findOne, update: SumupExportState.findOneAndUpdate };
  let products = [produkt(), produkt({ _id: 'p2', name: 'Teelicht', preis: 4, kategorie: 'werkstuck', article_number: 'WST-1' })];
  let saved = null;
  Portfolio.find = () => ({ select() { return this; }, sort() { return this; }, async lean() { return products; } });
  SumupExportState.findOne = () => ({ lean: async () => saved });
  SumupExportState.findOneAndUpdate = async (filter, update) => { saved = { exportedAt: update.$set.exportedAt, items: update.$set.items }; };
  const app = express();
  app.use('/portfolio', require('../src/routes/admin/portfolio'));
  const server = await new Promise((resolve) => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
  const base = `http://127.0.0.1:${server.address().port}/portfolio/export`;
  const originalSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = originalSecret || 'test-secret';
  const headers = { Authorization: `Bearer ${require('jsonwebtoken').sign({ id: 'a1', role: 'admin' }, process.env.JWT_SECRET)}` };
  const fetch = (url) => globalThis.fetch(url, { headers });
  try {
    const first = await fetch(`${base}/sumup-csv?all=1&nur=aenderungen`);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('x-sumup-rows'), '2');

    products = [produkt({ preis: 18 }), products[1]];
    const status = await (await fetch(`${base}/sumup-status?all=1`)).json();
    assert.deepEqual(status.data.geaendert, ['Holzstern']);
    assert.deepEqual(status.data.neu, []);

    const second = await fetch(`${base}/sumup-csv?all=1&nur=aenderungen`);
    assert.equal(second.headers.get('x-sumup-rows'), '1');
    const csv = await second.text();
    assert.match(csv, /"Holzstern","18\.00"/);
    assert.doesNotMatch(csv, /Teelicht/);

    const after = await (await fetch(`${base}/sumup-status?all=1`)).json();
    assert.deepEqual([after.data.neu.length, after.data.geaendert.length], [0, 0]);

    // Teil-Export: nur Deko wird exportiert, die Änderung am Werkstück bleibt für später vorgemerkt
    products = [produkt({ preis: 19 }), { ...products[1], preis: 5 }];
    const vorher = await (await fetch(`${base}/sumup-status?all=1`)).json();
    assert.deepEqual(vorher.data.proKategorie, { deko: { gesamt: 1, neu: 0, geaendert: 1 }, werkstuck: { gesamt: 1, neu: 0, geaendert: 1 } });
    const teil = await fetch(`${base}/sumup-csv?all=1&nur=aenderungen&kategorien=deko`);
    assert.equal(teil.headers.get('x-sumup-rows'), '1');
    assert.doesNotMatch(await teil.text(), /Teelicht/);
    const danach = await (await fetch(`${base}/sumup-status?all=1`)).json();
    assert.deepEqual(danach.data.geaendert, ['Teelicht']);
    assert.deepEqual(danach.data.entfernt, []);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    Portfolio.find = original.find;
    SumupExportState.findOne = original.findOne;
    SumupExportState.findOneAndUpdate = original.update;
    if (originalSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = originalSecret;
  }
});
