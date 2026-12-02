const { structuredExpenseController } = require('./structuredExpenseController');
const { prepareFahrtkosten } = require('../services/fahrtkosten');

module.exports = structuredExpenseController({ field: 'fahrt', label: 'Fahrtkosten', prepare: prepareFahrtkosten });
