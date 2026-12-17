const mongoose = require('mongoose');

const GeschaeftsjahrStatusSchema = new mongoose.Schema({
  jahr: { type: Number, required: true, unique: true, min: 2000, max: 2100 },
  abgeschlossen: { type: Boolean, default: false },
  abgeschlossenAm: { type: Date, default: null },
  wiedergeoeffnetAm: { type: Date, default: null },
  verlauf: {
    type: [{
      aktion: { type: String, enum: ['abgeschlossen', 'wiedergeoeffnet'], required: true },
      zeitpunkt: { type: Date, default: Date.now },
      benutzer: { type: String, default: null }
    }],
    default: []
  }
}, { timestamps: true, collection: 'geschaeftsjahr_status' });

module.exports = mongoose.model('GeschaeftsjahrStatus', GeschaeftsjahrStatusSchema);
