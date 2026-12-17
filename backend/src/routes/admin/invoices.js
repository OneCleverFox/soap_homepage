const express = require('express');
const invoiceService = require('../../controllers/invoiceService');
const marketReceipt = require('../../controllers/marketReceipt');
const multer = require('multer');
const Invoice = require('../../models/Invoice');
const mongoose = require('mongoose');
const { guardClosedYear } = require('../../middleware/closedYearGuard');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

function uploadMarketAttachment(req, res, next) {
  upload.single('file')(req, res, (error) => {
    if (error) return res.status(400).json({ success: false, message: error.code === 'LIMIT_FILE_SIZE' ? 'Die Datei darf höchstens 5 MB groß sein.' : 'Datei-Upload fehlgeschlagen.' });
    next();
  });
}
router.post('/market-receipts', uploadMarketAttachment, guardClosedYear, marketReceipt.create);
router.put('/market-receipts/:id', uploadMarketAttachment, guardClosedYear, marketReceipt.update);
router.delete('/market-receipts/:id', guardClosedYear, marketReceipt.remove);
router.get('/:id/market-attachment', marketReceipt.download);
router.get('/:id/market-preview', marketReceipt.preview);

async function rejectMarketChanges(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return next();
    const invoice = await Invoice.findById(req.params.id).select('source');
    if (invoice?.source === 'market') {
      return res.status(403).json({ success: false, message: 'Bitte verwenden Sie die Marktbeleg-Aktionen.' });
    }
    next();
  } catch (error) {
    console.error('Fehler beim Prüfen des Marktbelegs:', error);
    res.status(500).json({ success: false, message: 'Beleg konnte nicht geprüft werden.' });
  }
}

// @route   GET /api/admin/invoices
// @desc    Get all invoices with pagination and filtering
// @access  Private (Admin)
router.get('/', invoiceService.getAllInvoices);

// @route   POST /api/admin/invoices
// @desc    Create new invoice
// @access  Private (Admin)
router.post('/', guardClosedYear, invoiceService.createInvoice);

// @route   POST /api/admin/invoices/preview
// @desc    Preview invoice before creating
// @access  Private (Admin)
router.post('/preview', invoiceService.previewInvoice);

// @route   GET /api/admin/invoices/stats
// @desc    Get invoice statistics
// @access  Private (Admin)
router.get('/stats', invoiceService.getInvoiceStats);

// @route   GET /api/admin/invoices/:id
// @desc    Get invoice by ID
// @access  Private (Admin)
router.get('/:id', invoiceService.getInvoiceById);

// @route   GET /api/admin/invoices/:id/pdf
// @desc    Download invoice PDF
// @access  Private (Admin)
router.get('/:id/pdf', rejectMarketChanges, invoiceService.downloadInvoicePDF);

// @route   POST /api/admin/invoices/:id/send-email
// @desc    Send existing invoice via email to customer
// @access  Private (Admin)
router.post('/:id/send-email', rejectMarketChanges, invoiceService.sendInvoiceEmailById);

// @route   PUT /api/admin/invoices/:id
// @desc    Update invoice
// @access  Private (Admin)
router.put('/:id', rejectMarketChanges, guardClosedYear, invoiceService.updateInvoice);

// @route   PATCH /api/admin/invoices/:id/status
// @desc    Update invoice status
// @access  Private (Admin)
router.patch('/:id/status', rejectMarketChanges, guardClosedYear, invoiceService.updateInvoiceStatus);

// @route   DELETE /api/admin/invoices/:id
// @desc    Delete invoice (only drafts)
// @access  Private (Admin)
router.delete('/:id', rejectMarketChanges, guardClosedYear, invoiceService.deleteInvoice);

module.exports = router;