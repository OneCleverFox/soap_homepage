const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const express = require('express');
const Invoice = require('../src/models/Invoice');
const GuVRechnung = require('../src/models/GuVRechnung');
const GeschaeftsjahrStatus = require('../src/models/GeschaeftsjahrStatus');
const marketReceipt = require('../src/controllers/marketReceipt');

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    set() { return this; },
    attachment(name) { this.filename = name; return this; },
    send(value) { this.body = value; return this; }
  };
}

test('Marktbeleg speichert bezahlten Umsatz und unveränderte Excel-Datei', async () => {
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet('Verkäufe').addRow(['Seife', 12.5]);
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const originalNext = Invoice.getNextInvoiceNumber;
  const originalSave = Invoice.prototype.save;
  const originalFindOne = Invoice.findOne;
  let saved;
  Invoice.findOne = () => ({ select: async () => saved || null });
  Invoice.getNextInvoiceNumber = async () => ({ invoiceNumber: '2026-000001', sequenceNumber: 1 });
  Invoice.prototype.save = async function() {
    await this.validate();
    await new Promise((resolve, reject) => Invoice.schema.s.hooks.execPre('save', this, [], (err) => err ? reject(err) : resolve()));
    saved = this;
  };
  try {
    const req = { body: { venue: 'Herbstmarkt', date: '2026-11-30', amount: '12,50', requestId: '4a70f280-484d-4a80-8ae6-1babcd001234' }, file: { originalname: 'markt.xlsx', buffer } };
    const res = response();
    await marketReceipt.create(req, res);
    assert.equal(res.statusCode, 201);
    assert.equal(saved.source, 'market');
    assert.equal(saved.customer.customerData.company, 'Herbstmarkt');
    assert.equal(saved.status, 'paid');
    assert.equal(saved.payment.status, 'paid');
    assert.equal(saved.payment.paidDate.toISOString().slice(0, 10), '2026-11-30');
    assert.equal(saved.amounts.total, 12.5);
    assert.deepEqual(Buffer.from(saved.marketAttachment.data), buffer);

    const replay = response();
    await marketReceipt.create(req, replay);
    assert.equal(replay.statusCode, 200);
    assert.equal(replay.body.data.invoiceNumber, saved.invoiceNumber);
    const changed = response();
    await marketReceipt.create({ ...req, body: { ...req.body, amount: '15' } }, changed);
    assert.equal(changed.statusCode, 409);

    const attachmentReq = { params: { id: String(saved._id) } };
    const preview = response();
    await marketReceipt.preview(attachmentReq, preview);
    assert.deepEqual(preview.body.data.sheets[0].rows[0], ['Seife', '12.5']);
    const download = response();
    await marketReceipt.download(attachmentReq, download);
    assert.equal(download.filename, 'markt.xlsx');
    assert.deepEqual(Buffer.from(download.body), buffer);
  } finally {
    Invoice.getNextInvoiceNumber = originalNext;
    Invoice.prototype.save = originalSave;
    Invoice.findOne = originalFindOne;
  }
});

test('Ungültige Angaben und nicht lesbare Excel-Dateien werden abgewiesen', async () => {
  for (const body of [
    { venue: '', date: '2026-11-30', amount: '12' },
    { venue: 'Markt', date: '2026-02-30', amount: '12' },
    { venue: 'Markt', date: '2026-11-30', amount: '12.345' },
    { venue: 'Markt', date: '2026-11-30', amount: '0' }
  ]) {
    const res = response();
    await marketReceipt.create({ body: { ...body, requestId: '4a70f280-484d-4a80-8ae6-1babcd001234' }, file: { originalname: 'markt.xlsx', buffer: Buffer.from('not xlsx') } }, res);
    assert.equal(res.statusCode, 400);
  }
  const originalFindOne = Invoice.findOne;
  Invoice.findOne = () => ({ select: async () => null });
  try {
    const res = response();
    await marketReceipt.create({ body: { venue: 'Markt', date: '2026-11-30', amount: '12', requestId: '4a70f280-484d-4a80-8ae6-1babcd001234' }, file: { originalname: 'markt.xlsx', buffer: Buffer.from('not xlsx') } }, res);
    assert.equal(res.statusCode, 400);
  } finally {
    Invoice.findOne = originalFindOne;
  }
});

test('Bearbeiten aktualisiert Betrag und Zahlungsdatum und erhält Nummer und vorhandene Datei', async () => {
  const originalUpdate = Invoice.findOneAndUpdate;
  const originalExists = GuVRechnung.exists;
  let filter;
  let changes;
  GuVRechnung.exists = async () => null;
  Invoice.findOneAndUpdate = async (query, update) => {
    filter = query;
    changes = update.$set;
    return { _id: query._id, invoiceNumber: '2026-000026' };
  };
  const req = {
    params: { id: '507f1f77bcf86cd799439011' },
    body: { venue: 'Neuer Markt', date: '2026-12-01', amount: '45,20' }
  };
  try {
    const res = response();
    await marketReceipt.update(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.invoiceNumber, '2026-000026');
    assert.equal(filter.source, 'market');
    assert.equal(changes['customer.customerData.company'], 'Neuer Markt');
    assert.equal(changes['amounts.total'], 45.2);
    assert.equal(changes['items.0.total'], 45.2);
    assert.equal(changes['payment.paidAmount'], 45.2);
    assert.equal(changes['payment.paidDate'].toISOString().slice(0, 10), '2026-12-01');
    assert.equal(changes.marketFingerprint, null);
    assert.equal('invoiceNumber' in changes, false);
    assert.equal('marketAttachment' in changes, false);

    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet('Neu').addRow(['Verkauf']);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const replaced = response();
    await marketReceipt.update({ ...req, file: { originalname: 'neu.xlsx', buffer } }, replaced);
    assert.equal(replaced.statusCode, 200);
    assert.equal(changes.marketAttachment.name, 'neu.xlsx');
    assert.deepEqual(changes.marketAttachment.data, buffer);

    changes = null;
    const invalid = response();
    await marketReceipt.update({ ...req, file: { originalname: 'neu.xlsx', buffer: Buffer.from('ungültig') } }, invalid);
    assert.equal(invalid.statusCode, 400);
    assert.equal(changes, null);
  } finally {
    Invoice.findOneAndUpdate = originalUpdate;
    GuVRechnung.exists = originalExists;
  }
});

test('Löschen betrifft nur Marktbelege und blockiert verknüpfte EÜR-Einträge', async () => {
  const originalDelete = Invoice.findOneAndDelete;
  const originalUpdate = Invoice.findOneAndUpdate;
  const originalExists = GuVRechnung.exists;
  let deletedFilter;
  Invoice.findOneAndDelete = async (filter) => { deletedFilter = filter; return { _id: filter._id }; };
  Invoice.findOneAndUpdate = async () => { throw new Error('Darf nicht aktualisieren'); };
  const req = { params: { id: '507f1f77bcf86cd799439011' }, body: { venue: 'Markt', date: '2026-11-30', amount: '12' } };
  try {
    GuVRechnung.exists = async () => ({ _id: 'linked' });
    const blockedDelete = response();
    await marketReceipt.remove(req, blockedDelete);
    assert.equal(blockedDelete.statusCode, 409);
    assert.equal(deletedFilter, undefined);
    const blockedUpdate = response();
    await marketReceipt.update(req, blockedUpdate);
    assert.equal(blockedUpdate.statusCode, 409);

    GuVRechnung.exists = async () => null;
    const deleted = response();
    await marketReceipt.remove(req, deleted);
    assert.equal(deleted.statusCode, 200);
    assert.deepEqual(deletedFilter, { _id: req.params.id, source: 'market' });

    Invoice.findOneAndDelete = async () => null;
    const missing = response();
    await marketReceipt.remove(req, missing);
    assert.equal(missing.statusCode, 404);
  } finally {
    Invoice.findOneAndDelete = originalDelete;
    Invoice.findOneAndUpdate = originalUpdate;
    GuVRechnung.exists = originalExists;
  }
});

test('Marktbeleg-Routen akzeptieren Bearbeitung mit Datei und anschließendes Löschen', async () => {
  const originalUpdate = Invoice.findOneAndUpdate;
  const originalDelete = Invoice.findOneAndDelete;
  const originalExists = GuVRechnung.exists;
  const originalFindById = Invoice.findById;
  const originalStatusFind = GeschaeftsjahrStatus.find;
  let closedYears = [];
  let changes;
  GuVRechnung.exists = async () => null;
  Invoice.findById = () => ({ select() { return this; }, async lean() { return { status: 'paid', payment: { paidDate: new Date('2026-11-30T12:00:00Z') } }; } });
  GeschaeftsjahrStatus.find = (filter) => ({
    select() { return this; },
    async lean() { return closedYears.filter((year) => filter.jahr.$in.includes(year)).map((jahr) => ({ jahr })); }
  });
  Invoice.findOneAndUpdate = async (filter, update) => {
    changes = update.$set;
    return { _id: filter._id, invoiceNumber: '2026-000026' };
  };
  Invoice.findOneAndDelete = async (filter) => ({ _id: filter._id });
  const app = express();
  app.use('/invoices', require('../src/routes/admin/invoices'));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  try {
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet('Verkäufe').addRow(['Seife', 42]);
    const data = await workbook.xlsx.writeBuffer();
    const form = () => {
      const body = new FormData();
      body.append('venue', 'Markt');
      body.append('date', '2026-11-30');
      body.append('amount', '42');
      body.append('file', new Blob([data]), 'verkauf.xlsx');
      return body;
    };
    const url = `http://127.0.0.1:${server.address().port}/invoices/market-receipts/507f1f77bcf86cd799439011`;
    closedYears = [2026];
    const locked = await fetch(url, { method: 'PUT', body: form() });
    assert.equal(locked.status, 423);
    assert.equal((await locked.json()).code, 'YEAR_CLOSED');
    assert.equal((await fetch(url, { method: 'DELETE' })).status, 423);
    assert.equal(changes, undefined);
    closedYears = [];
    const updated = await fetch(url, { method: 'PUT', body: form() });
    assert.equal(updated.status, 200);
    assert.equal(changes.marketAttachment.name, 'verkauf.xlsx');
    assert.equal(changes['amounts.total'], 42);
    const deleted = await fetch(url, { method: 'DELETE' });
    assert.equal(deleted.status, 200);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    Invoice.findOneAndUpdate = originalUpdate;
    Invoice.findOneAndDelete = originalDelete;
    Invoice.findById = originalFindById;
    GeschaeftsjahrStatus.find = originalStatusFind;
    GuVRechnung.exists = originalExists;
  }
});
