// Übersetzt Mongoose-Validierungsfehler in verständliche deutsche Meldungen für das Admin-Formular.
const FELD_LABELS = {
  name: 'Produktname',
  gramm: 'Gewicht (g)',
  preis: 'Preis (€)',
  kategorie: 'Kategorie',
  reihenfolge: 'Reihenfolge',
  seife: 'Seife',
  aroma: 'Aroma',
  seifenform: 'Seifenform',
  verpackung: 'Verpackung'
};

const feldLabel = (pfad) => FELD_LABELS[pfad] || FELD_LABELS[String(pfad).split('.')[0]] || pfad;

function validierungsAntwort(error) {
  const errors = Object.entries(error.errors || {}).map(([pfad, err]) => {
    if (err.name === 'CastError' || err.kind === 'required') return `${feldLabel(pfad)} fehlt oder ist ungültig`;
    return err.message;
  });
  return {
    success: false,
    message: errors.length ? `Bitte prüfen: ${errors.join(' · ')}` : 'Validierungsfehler',
    errors
  };
}

module.exports = { validierungsAntwort };
