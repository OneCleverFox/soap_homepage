const test = require('node:test');
const assert = require('node:assert/strict');
const Invoice = require('../src/models/Invoice');
const invoiceService = require('../src/controllers/invoiceService');

test('Jahresstatistik grenzt Rechnungen nach Zahlungsdatum beziehungsweise Rechnungsdatum ab', async () => {
  const originalCount = Invoice.countDocuments;
  const originalAggregate = Invoice.aggregate;
  const originalFind = Invoice.find;
  let filter;
  Invoice.countDocuments = async () => 0;
  Invoice.aggregate = async (pipeline) => { filter = pipeline[0].$match; return []; };
  Invoice.find = () => ({ populate: async () => [] });
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
  try {
    await invoiceService.getInvoiceStats({ query: { year: '2026' } }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(filter.$expr.$and[0], {
      $gte: [{ $ifNull: ['$payment.paidDate', '$dates.invoiceDate'] }, new Date('2026-01-01T00:00:00.000Z')]
    });
    assert.deepEqual(filter.$expr.$and[1], {
      $lt: [{ $ifNull: ['$payment.paidDate', '$dates.invoiceDate'] }, new Date('2027-01-01T00:00:00.000Z')]
    });
    const invalid = { ...res, statusCode: 200, body: null };
    await invoiceService.getInvoiceStats({ query: { year: 'bad' } }, invalid);
    assert.equal(invalid.statusCode, 400);
  } finally {
    Invoice.countDocuments = originalCount;
    Invoice.aggregate = originalAggregate;
    Invoice.find = originalFind;
  }
});
