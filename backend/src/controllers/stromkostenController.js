const { structuredExpenseController } = require('./structuredExpenseController');
const { prepareStromkosten } = require('../services/stromkosten');

function prepare(body, req) {
  const data = prepareStromkosten(body);
  if (body.bildEntfernen != null && !['true', 'false'].includes(body.bildEntfernen)) {
    throw new Error('Ungültige Bildauswahl.');
  }
  if (req.file && body.bildEntfernen === 'true') throw new Error('Bitte entweder ein Bild auswählen oder das vorhandene Bild entfernen.');
  if (req.file) data.image_url = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;
  else if (body.bildEntfernen === 'true') data.image_url = null;
  return data;
}

module.exports = structuredExpenseController({ field: 'strom', label: 'Stromkosten', prepare });
