const mongoose = require('mongoose');

// Stand des letzten SumUp-CSV-Exports: Produkt-ID → Signatur der exportierten Zeile (Name, Preis, Kategorie, …).
const SumupExportStateSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, default: 'sumup' },
  exportedAt: { type: Date, default: null },
  items: { type: Map, of: String, default: {} }
}, { timestamps: true, collection: 'sumup_export_state' });

module.exports = mongoose.model('SumupExportState', SumupExportStateSchema);
