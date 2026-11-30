const ExcelJS = require('exceljs');
const Invoice = require('../models/Invoice');
const GuVRechnung = require('../models/GuVRechnung');
const crypto = require('crypto');
const mongoose = require('mongoose');

const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

async function workbookFromBuffer(buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  if (!workbook.worksheets.length) throw new Error('Die Excel-Datei enthält kein Tabellenblatt.');
  return workbook;
}

function parseFields(body) {
  const venue = typeof body.venue === 'string' ? body.venue.trim() : '';
  const date = body.date;
  const amountText = String(body.amount || '').replace(',', '.');
  const amount = Number(amountText);
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? new Date(`${date}T12:00:00.000Z`) : null;
  if (!venue || venue.length > 200 || !parsedDate || Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== date || !/^\d+(\.\d{1,2})?$/.test(amountText) ||
      !Number.isFinite(amount) || amount <= 0 || amount > 100000000) {
    return null;
  }
  return { venue, date, amount, parsedDate };
}

exports.create = async (req, res) => {
  const fields = parseFields(req.body);
  const requestId = req.body.requestId;
  if (!fields ||
      typeof requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
    return res.status(400).json({ success: false, message: 'Bitte Veranstaltungsort, gültiges Datum und positiven Betrag mit höchstens zwei Nachkommastellen angeben.' });
  }
  const { venue, date, amount, parsedDate } = fields;
  if (!req.file || !/\.xlsx$/i.test(req.file.originalname)) {
    return res.status(400).json({ success: false, message: 'Bitte eine Excel-Datei im .xlsx-Format hochladen (maximal 5 MB).' });
  }
  const filename = req.file.originalname.split(/[\\/]/).pop();
  const fingerprint = crypto.createHash('sha256')
    .update(JSON.stringify([venue, date, amount, filename]))
    .update(req.file.buffer)
    .digest('hex');
  async function replay() {
    const existing = await Invoice.findOne({ marketRequestId: requestId }).select('+marketFingerprint');
    if (!existing) return false;
    if (existing.marketFingerprint !== fingerprint) {
      res.status(409).json({ success: false, message: 'Der vorherige Beleg wurde bereits gespeichert. Bitte prüfen Sie ihn, bevor Sie einen weiteren Beleg erfassen.' });
    } else {
      res.json({ success: true, message: 'Marktbeleg war bereits gespeichert.', data: { id: existing._id, invoiceNumber: existing.invoiceNumber } });
    }
    return true;
  }
  try {
    if (await replay()) return;
  } catch (error) {
    console.error('Fehler beim Prüfen des Marktbelegs:', error);
    return res.status(500).json({ success: false, message: 'Marktbeleg konnte nicht geprüft werden.' });
  }
  try {
    await workbookFromBuffer(req.file.buffer);
  } catch (error) {
    console.error('Ungültiger Marktbeleg:', error.message);
    return res.status(400).json({ success: false, message: 'Die Excel-Datei konnte nicht gelesen werden.' });
  }
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      const { invoiceNumber, sequenceNumber } = await Invoice.getNextInvoiceNumber();
      const invoice = new Invoice({
        invoiceNumber, sequenceNumber, source: 'market',
        customer: { customerData: { company: venue } },
        items: [{ productData: { name: 'Marktverkauf' }, quantity: 1, unitPrice: amount, total: amount }],
        amounts: { subtotal: amount, total: amount, shippingCost: 0, vatRate: 0, displayVat: false },
        tax: { vatExempt: true },
        dates: { invoiceDate: parsedDate, dueDate: parsedDate },
        status: 'paid',
        payment: { method: 'pending', status: 'paid', paidDate: parsedDate, paidAmount: amount },
        marketRequestId: requestId, marketFingerprint: fingerprint,
        marketAttachment: { name: filename, data: req.file.buffer }
      });
      try {
        await invoice.save();
        return res.status(201).json({ success: true, message: 'Marktbeleg gespeichert.', data: { id: invoice._id, invoiceNumber } });
      } catch (error) {
        if (error.code !== 11000) throw error;
        if (await replay()) return;
        if (attempt === 4) throw error;
      }
    }
  } catch (error) {
    console.error('Fehler beim Speichern des Marktbelegs:', error);
    return res.status(500).json({ success: false, message: 'Marktbeleg konnte nicht gespeichert werden.' });
  }
};

exports.update = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Ungültige Beleg-ID.' });
  }
  const fields = parseFields(req.body);
  if (!fields) {
    return res.status(400).json({ success: false, message: 'Bitte Veranstaltungsort, gültiges Datum und positiven Betrag mit höchstens zwei Nachkommastellen angeben.' });
  }
  if (req.file) {
    if (!/\.xlsx$/i.test(req.file.originalname)) {
      return res.status(400).json({ success: false, message: 'Bitte eine Excel-Datei im .xlsx-Format hochladen (maximal 5 MB).' });
    }
    try {
      await workbookFromBuffer(req.file.buffer);
    } catch (error) {
      console.error('Ungültiger Marktbeleg:', error.message);
      return res.status(400).json({ success: false, message: 'Die Excel-Datei konnte nicht gelesen werden.' });
    }
  }
  try {
    if (await GuVRechnung.exists({ invoiceId: req.params.id })) {
      return res.status(409).json({ success: false, message: 'Der Beleg ist mit einem EÜR-Eintrag verknüpft. Bitte diese Verknüpfung zuerst entfernen.' });
    }
    const { venue, amount, parsedDate } = fields;
    const update = {
      'customer.customerData.company': venue,
      'dates.invoiceDate': parsedDate,
      'dates.dueDate': parsedDate,
      'payment.paidDate': parsedDate,
      'payment.paidAmount': amount,
      'items.0.unitPrice': amount,
      'items.0.total': amount,
      'amounts.subtotal': amount,
      'amounts.total': amount,
      marketFingerprint: null
    };
    if (req.file) {
      update.marketAttachment = { name: req.file.originalname.split(/[\\/]/).pop(), data: req.file.buffer };
    }
    const invoice = await Invoice.findOneAndUpdate(
      { _id: req.params.id, source: 'market' }, { $set: update }, { new: true, runValidators: true }
    );
    if (!invoice) return res.status(404).json({ success: false, message: 'Marktbeleg nicht gefunden.' });
    return res.json({ success: true, message: 'Marktbeleg aktualisiert.', data: { id: invoice._id, invoiceNumber: invoice.invoiceNumber } });
  } catch (error) {
    console.error('Fehler beim Aktualisieren des Marktbelegs:', error);
    return res.status(500).json({ success: false, message: 'Marktbeleg konnte nicht aktualisiert werden.' });
  }
};

exports.remove = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Ungültige Beleg-ID.' });
  }
  try {
    if (await GuVRechnung.exists({ invoiceId: req.params.id })) {
      return res.status(409).json({ success: false, message: 'Der Beleg ist mit einem EÜR-Eintrag verknüpft. Bitte diese Verknüpfung zuerst entfernen.' });
    }
    const invoice = await Invoice.findOneAndDelete({ _id: req.params.id, source: 'market' });
    if (!invoice) return res.status(404).json({ success: false, message: 'Marktbeleg nicht gefunden.' });
    return res.json({ success: true, message: 'Marktbeleg endgültig gelöscht.' });
  } catch (error) {
    console.error('Fehler beim Löschen des Marktbelegs:', error);
    return res.status(500).json({ success: false, message: 'Marktbeleg konnte nicht gelöscht werden.' });
  }
};

async function getAttachment(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(400).json({ success: false, message: 'Ungültige Beleg-ID.' });
    return null;
  }
  const invoice = await Invoice.findOne({ _id: req.params.id, source: 'market' }).select('+marketAttachment.data marketAttachment.name');
  if (!invoice || !invoice.marketAttachment?.data) {
    res.status(404).json({ success: false, message: 'Marktbeleg nicht gefunden.' });
    return null;
  }
  return invoice.marketAttachment;
}

exports.download = async (req, res) => {
  try {
    const attachment = await getAttachment(req, res);
    if (!attachment) return;
    res.set('Content-Type', MIME);
    res.attachment(attachment.name);
    res.send(attachment.data);
  } catch (error) {
    console.error('Fehler beim Laden des Marktbelegs:', error);
    res.status(500).json({ success: false, message: 'Beleg konnte nicht geladen werden.' });
  }
};

exports.preview = async (req, res) => {
  try {
    const attachment = await getAttachment(req, res);
    if (!attachment) return;
    const workbook = await workbookFromBuffer(attachment.data);
    const sheets = workbook.worksheets.slice(0, 10).map((sheet) => {
      const rows = [];
      const rowLimit = Math.min(sheet.rowCount, 100);
      const columnLimit = Math.min(sheet.columnCount, 30);
      for (let i = 1; i <= rowLimit; i++) {
        const row = sheet.getRow(i);
        rows.push(Array.from({ length: columnLimit }, (_, j) => row.getCell(j + 1).text));
      }
      return { name: sheet.name, rows, truncated: sheet.rowCount > rowLimit || sheet.columnCount > columnLimit };
    });
    res.json({ success: true, data: { name: attachment.name, sheets, truncated: workbook.worksheets.length > 10 } });
  } catch (error) {
    console.error('Fehler bei der Marktbeleg-Vorschau:', error);
    res.status(500).json({ success: false, message: 'Vorschau konnte nicht geladen werden. Bitte Datei herunterladen.' });
  }
};
