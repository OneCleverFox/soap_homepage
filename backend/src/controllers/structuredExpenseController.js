const mongoose = require('mongoose');
const GuVRechnung = require('../models/GuVRechnung');

function structuredExpenseController({ field, label, prepare }) {
  async function save(req, res, editing) {
    let data;
    try {
      data = prepare(req.body, req);
    } catch (error) {
      return res.status(400).json({ success: false, message: error.message });
    }
    try {
      let entry;
      if (editing) {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
          return res.status(400).json({ success: false, message: 'Ungültige Eintrags-ID.' });
        }
        const current = await GuVRechnung.findOne({ _id: req.params.id, [field]: { $ne: null } });
        if (!current) return res.status(404).json({ success: false, message: `${label}-Eintrag nicht gefunden.` });
        if (current.geschaeftsjahr !== data.geschaeftsjahr) {
          data.steuerlaufnummer = null;
          data.steuerlaufnummerWert = null;
          data.steuerlaufnummerTyp = null;
          data.steuerlaufnummerJahr = null;
        }
        current.set(data);
        entry = await current.save();
      } else {
        const userId = req.user?.id || req.user?.userId;
        entry = await GuVRechnung.create({
          ...data,
          erstelltVon: mongoose.Types.ObjectId.isValid(userId) ? userId : null
        });
      }
      return res.status(editing ? 200 : 201).json({ success: true, data: entry });
    } catch (error) {
      console.error(`${label} konnten nicht gespeichert werden:`, error);
      return res.status(500).json({ success: false, message: `${label} konnten nicht gespeichert werden.` });
    }
  }
  return {
    create: (req, res) => save(req, res, false),
    update: (req, res) => save(req, res, true)
  };
}

module.exports = { structuredExpenseController };
