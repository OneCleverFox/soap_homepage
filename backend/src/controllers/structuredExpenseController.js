const mongoose = require('mongoose');
const GuVRechnung = require('../models/GuVRechnung');
const years = require('../services/geschaeftsjahr');
const numbering = require('../services/belegnummern');

function structuredExpenseController({ field, label, prepare }) {
  async function save(req, res, editing) {
    let data;
    try {
      data = prepare(req.body, req);
    } catch (error) {
      return res.status(400).json({ success: false, message: error.message });
    }
    try {
      const affectedYears = [years.yearOf(data.datum)];
      let entry;
      if (editing) {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
          return res.status(400).json({ success: false, message: 'Ungültige Eintrags-ID.' });
        }
        const current = await GuVRechnung.findOne({ _id: req.params.id, [field]: { $ne: null } });
        if (!current) return res.status(404).json({ success: false, message: `${label}-Eintrag nicht gefunden.` });
        affectedYears.push(years.yearOf(current.datum));
        await years.assertYearsOpen(affectedYears);
        current.set(data);
        entry = await current.save();
      } else {
        await years.assertYearsOpen(affectedYears);
        const userId = req.user?.id || req.user?.userId;
        entry = await GuVRechnung.create({
          ...data,
          erstelltVon: mongoose.Types.ObjectId.isValid(userId) ? userId : null
        });
      }
      // Die Belegnummern aller betroffenen Jahre werden lückenlos neu vergeben.
      await numbering.renumberYearsSafely(affectedYears);
      return res.status(editing ? 200 : 201).json({ success: true, data: entry });
    } catch (error) {
      if (years.respondIfYearClosed(res, error)) return;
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
