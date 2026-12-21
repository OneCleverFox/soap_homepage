const express = require('express');
const Portfolio = require('../../models/Portfolio');
const ServiceLeistung = require('../../models/ServiceLeistung');
const Giessform = require('../../models/Giessform');
const Warenberechnung = require('../../models/Warenberechnung');
const { optimizeMainImage } = require('../../middleware/imageOptimization');
const { authenticateToken } = require('../../middleware/auth');
const ZusatzinhaltsstoffeService = require('../../services/zusatzinhaltsstoffeService');
const { generateArticleNumber } = require('../../services/articleNumberService');
const { normalizeDruckDetails } = require('../../services/druckDetails');
const { normalizeDekoDetails } = require('../../services/dekoDetails');
const { normalizeBildDetails } = require('../../services/bildDetails');
const { validierungsAntwort } = require('../../services/portfolioValidierung');
const SumupExportState = require('../../models/SumupExportState');
const { buildSumupRows, diffAgainstSnapshot, toSumupCsv, parseKategorien, nextSnapshot, kategorieUebersicht } = require('../../services/sumupExport');
const { cacheManager } = require('../../utils/cacheManager');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');

const router = express.Router();

const mapServiceTypeLabel = (serviceType) => {
  const normalized = String(serviceType || '').toLowerCase();
  if (normalized === 'plotterarbeiten') {
    return 'Plotterarbeiten';
  }
  if (normalized === 'kerzenzubehoer' || normalized === 'kerzenzubehör') {
    return 'Kerzenzubehör';
  }
  return 'Leistung';
};

// Public-Portfolio-Cache invalidieren, damit /api/portfolio/with-prices sofort neue Daten liefert
function invalidatePublicPortfolioCache(reason = 'admin update') {
  const existing = global.portfolioCache || {};
  global.portfolioCache = {
    ...existing,
    data: null,
    timestamp: 0,
    version: Date.now()
  };
  cacheManager.invalidateProductCache();
  console.log(`🗑️ Public portfolio cache invalidated (${reason})`);
}

// Multer-Konfiguration für Portfolio-Uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadPath = path.join(__dirname, '../../../uploads/products');
    if (!fs.existsSync(uploadPath)) {
      fs.mkdirSync(uploadPath, { recursive: true });
    }
    cb(null, uploadPath);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, 'product-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const fileFilter = (req, file, cb) => {
  if (file.mimetype.startsWith('image/')) {
    cb(null, true);
  } else {
    cb(new Error('Nur Bilddateien sind erlaubt!'), false);
  }
};

const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024 // 10MB Limit
  }
});

// Upload mit verständlichen Fehlermeldungen (z. B. zu große Handyfotos) statt allgemeinem Serverfehler
const uploadSingleImage = (req, res, next) => {
  upload.single('image')(req, res, (error) => {
    if (!error) return next();
    const message = error.code === 'LIMIT_FILE_SIZE'
      ? 'Das Bild ist größer als 10 MB. Bitte ein kleineres Bild wählen.'
      : error.message || 'Bild konnte nicht verarbeitet werden.';
    return res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ success: false, message });
  });
};

// MongoDB speichert höchstens 16 MB je Produkt (inkl. aller Bilder)
const isDocumentTooLarge = (error) => /too large|BSONObjectTooLarge|exceeds maximum/i.test(String(error?.message || '')) || error?.code === 10334;

// @route   GET /api/admin/portfolio
// @desc    Alle Portfolio-Produkte für Admin abrufen
// @access  Private (Admin only)
router.get('/', async (req, res) => {
  try {
    const startTime = Date.now();
    console.log('📋 Admin Portfolio: Lade Produkte...');
    
    // 🚀 KRITISCHE OPTIMIERUNG: Aggregation um Bilder-Metadaten ohne Base64 zu laden
    const products = await Portfolio.aggregate([
      // Alle Produkte auswählen
      { $match: {} },
      
      // Felder projizieren - bilder.galerie nur mit Metadaten, ohne data-Feld
      { $project: {
        name: 1,
        article_number: 1,
        seife: 1,
        gramm: 1,
        aroma: 1,
        seifenform: 1,
        zusatz: 1,
        optional: 1,
        verpackung: 1,
        preis: 1,
        sale: 1,
        beschreibung: 1,
        weblink: 1,
        aktiv: 1,
        reihenfolge: 1,
        rohseifenKonfiguration: 1,
        zusatzinhaltsstoffe: 1,
        abmessungen: 1,
        giesswerkstoffKonfiguration: 1,
        giesszusatzstoffe: 1,
        schmuckDetails: 1,
        druckDetails: 1,
        dekoDetails: 1,
        bildDetails: 1,
        gpsr: 1,
        kategorie: 1,
        giessform: 1,
        giesswerkstoff: 1,
        createdAt: 1,
        updatedAt: 1,
        // Nur ein Kennzeichen, ob ein Hauptbild existiert (ohne die Bilddaten zu laden); nötig für den Meta-Katalog-Hinweis
        hatHauptbild: {
          $or: [
            { $gt: [{ $strLenCP: { $ifNull: ['$bilder.hauptbild', ''] } }, 0] },
            { $gt: [{ $strLenCP: { $ifNull: ['$bilder.hauptbildData.contentType', ''] } }, 0] }
          ]
        },
        // Bilder-Struktur OHNE Base64-Daten
        'bilder.galerie': {
          $map: {
            input: { $ifNull: ['$bilder.galerie', []] },
            as: 'img',
            in: {
              contentType: '$$img.contentType',
              alt_text: '$$img.alt_text'
            }
          }
        }
      }},
      
      // Sortierung
      { $sort: { reihenfolge: 1, createdAt: -1 } }
    ]);
    
    // Populate nach Aggregation manuell
    await Portfolio.populate(products, [
      { path: 'giessform', select: 'inventarnummer name form material verfuegbar laengeMm breiteMm tiefeMm' },
      { path: 'giesswerkstoff', select: 'bezeichnung typ konsistenz verfuegbar' }
    ]);
    
    const dbDuration = Date.now() - startTime;
    console.log(`⚡ DB Query abgeschlossen: ${dbDuration}ms - ${products.length} Produkte (OHNE Bilder!)`);
    
    // 🚀 Bild-URLs generieren (ohne die echten Bilddaten zu haben)
    const optimizedProducts = products.map(product => {
      // Da wir .lean() verwenden, ist product bereits ein Plain Object
      
      if (!product.bilder) {
        product.bilder = {};
      }
      
      // Hauptbild-URL setzen mit Cache-Busting-Timestamp
      const timestamp = product.updatedAt ? new Date(product.updatedAt).getTime() : Date.now();
      product.bilder.hauptbild = {
        url: `/api/portfolio/${product._id}/image/main?t=${timestamp}`,
        type: 'image/jpeg'
      };
      
      // Galerie-URLs generieren (wenn galerie existiert)
      // Hinweis: galerie ist ein Array, aber ohne data-Felder wegen .select()
      if (product.bilder.galerie && Array.isArray(product.bilder.galerie)) {
        product.bilder.galerie = product.bilder.galerie.map((img, index) => ({
          url: `/api/portfolio/${product._id}/image/gallery/${index}?t=${timestamp}`,
          type: img.contentType || 'image/jpeg',
          alt_text: img.alt_text || ''
        }));
      } else {
        product.bilder.galerie = [];
      }
      
      return product;
    });
    
    const totalDuration = Date.now() - startTime;
    console.log(`✅ Admin Portfolio: Komplett in ${totalDuration}ms (DB: ${dbDuration}ms, Transform: ${totalDuration - dbDuration}ms)`);
    
    res.json({
      success: true,
      count: optimizedProducts.length,
      data: optimizedProducts
    });
  } catch (error) {
    console.error('Admin Portfolio Load Error:', error);
    res.status(500).json({
      success: false,
      message: 'Fehler beim Laden der Portfolio-Daten'
    });
  }
});

// @route   POST /api/admin/portfolio/export-price-list
// @desc    Excel-Preisliste mit Produktnamen und Preisen exportieren
// @access  Private (Admin only)
router.post('/export-price-list', async (req, res) => {
  try {
    const validCategories = new Set(['seife', 'werkstuck', 'schmuck', 'druck3d', 'deko', 'bilder', 'plotter', 'serviceleistungen', 'kerzenzubehoer']);
    const categoryLabels = {
      seife: 'Seifen',
      werkstuck: 'Werkstücke',
      schmuck: 'Schmuck',
      druck3d: '3D-Druck',
      deko: 'Deko-Unikate',
      bilder: 'Bilder',
      plotter: 'Plotterarbeiten',
      serviceleistungen: 'Service & Leistungen',
      kerzenzubehoer: 'Kerzenzubehör'
    };
    const categoryOrder = ['seife', 'werkstuck', 'schmuck', 'druck3d', 'deko', 'bilder', 'plotter', 'serviceleistungen', 'kerzenzubehoer'];

    const requestedCategories = Array.isArray(req.body?.categories)
      ? req.body.categories
      : [];
    const layout = req.body?.layout === 'angebot' ? 'angebot' : 'a5';

    const categories = requestedCategories
      .map((category) => String(category).trim().toLowerCase())
      .filter((category) => validCategories.has(category));

    const effectiveCategories = categories.length > 0
      ? categories
      : [...categoryOrder];

    const includeServiceLeistungen =
      effectiveCategories.includes('serviceleistungen') ||
      effectiveCategories.includes('kerzenzubehoer');
    const serviceTypeFilter =
      effectiveCategories.includes('kerzenzubehoer') && !effectiveCategories.includes('serviceleistungen')
        ? { serviceType: 'kerzenzubehoer' }
        : {};

    const portfolioCategories = effectiveCategories.filter(
      (category) => category !== 'serviceleistungen' && category !== 'kerzenzubehoer'
    );

    const filter = {};
    if (portfolioCategories.length > 0 && portfolioCategories.length < 4) {
      filter.kategorie = { $in: portfolioCategories };
    }

    const products = portfolioCategories.length > 0
      ? await Portfolio.find(filter)
      .select('name preis kategorie article_number')
      .sort({ name: 1 })
      .lean()
      : [];

    const serviceLeistungen = includeServiceLeistungen
      ? await ServiceLeistung.find({
        ...serviceTypeFilter,
        isActive: true
      })
        .select('name defaultPrice sku serviceType sortOrder')
        .sort({ sortOrder: 1, name: 1 })
        .lean()
      : [];

    const groupedProducts = categoryOrder
      .filter((category) => effectiveCategories.includes(category))
      .map((category) => ({
        key: category,
        label: categoryLabels[category] || category,
        items: category === 'serviceleistungen' || category === 'kerzenzubehoer'
          ? serviceLeistungen.map((entry) => ({
            article_number: entry.sku || '',
            name: `${entry.name || ''}${mapServiceTypeLabel(entry.serviceType) ? ` (${mapServiceTypeLabel(entry.serviceType)})` : ''}`,
            preis: Number(entry.defaultPrice) || 0,
            kategorie: category
          }))
          : products
            .filter((product) => product.kategorie === category)
            .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'de'))
      }))
      .filter((group) => group.items.length > 0);

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Preisliste');

    worksheet.pageSetup = {
      paperSize: layout === 'angebot' ? 9 : 11,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: {
        left: 0.3,
        right: 0.3,
        top: 0.4,
        bottom: 0.4,
        header: 0.2,
        footer: 0.2
      }
    };

    worksheet.columns = [
      { key: 'article', width: 18 },
      { key: 'name', width: 42 },
      { key: 'price', width: 14 }
    ];

    if (layout === 'angebot') {
      const logoPath = path.join(__dirname, '../../../../frontend/public/LOGO.png');
      if (fs.existsSync(logoPath)) {
        const logoImageId = workbook.addImage({
          buffer: fs.readFileSync(logoPath),
          extension: 'png'
        });
        worksheet.addImage(logoImageId, {
          tl: { col: 2.1, row: 0.1 },
          ext: { width: 140, height: 80 }
        });
      }
    }

    const titleText = layout === 'angebot'
      ? 'ANGEBOT - PREISÜBERSICHT'
      : 'Glücksmomente Manufaktur - Preisliste';

    const titleRow = worksheet.addRow([titleText, '', '']);
    worksheet.mergeCells(`A${titleRow.number}:C${titleRow.number}`);
    titleRow.font = { name: 'Calibri', size: 16, bold: true };
    titleRow.alignment = { horizontal: 'left', vertical: 'middle' };
    titleRow.height = 26;

    if (layout === 'angebot') {
      const subTitleRow = worksheet.addRow(['Glücksmomente - Handgemachte Unikate und Seifen', '', '']);
      worksheet.mergeCells(`A${subTitleRow.number}:C${subTitleRow.number}`);
      subTitleRow.font = { name: 'Calibri', size: 11, color: { argb: 'FF1F4E78' } };
      subTitleRow.alignment = { horizontal: 'left', vertical: 'middle' };
    }

    const dateRow = worksheet.addRow([`Stand: ${new Date().toLocaleDateString('de-DE')}`, '', '']);
    worksheet.mergeCells(`A${dateRow.number}:C${dateRow.number}`);
    dateRow.font = { name: 'Calibri', size: 10, color: { argb: 'FF555555' } };
    dateRow.alignment = { horizontal: 'left', vertical: 'middle' };

    worksheet.addRow(['', '', '']);

    const applyTableBorder = (row) => {
      row.eachCell((cell) => {
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFD9D9D9' } },
          left: { style: 'thin', color: { argb: 'FFD9D9D9' } },
          bottom: { style: 'thin', color: { argb: 'FFD9D9D9' } },
          right: { style: 'thin', color: { argb: 'FFD9D9D9' } }
        };
      });
    };

    groupedProducts.forEach((group, index) => {
      if (index > 0) {
        const pageBreakRow = worksheet.addRow(['', '', '']);
        pageBreakRow.addPageBreak();
      }

      const categoryRow = worksheet.addRow([group.label.toUpperCase(), '', '']);
      worksheet.mergeCells(`A${categoryRow.number}:C${categoryRow.number}`);
      categoryRow.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF1F4E78' } };
      categoryRow.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFEAF2FB' }
      };
      categoryRow.alignment = { horizontal: 'left', vertical: 'middle' };
      categoryRow.height = 22;

      const headerRow = worksheet.addRow(['Artikelnummer', 'Produktname', 'Preis']);
      headerRow.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      headerRow.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF1F4E78' }
      };
      headerRow.alignment = { horizontal: 'left', vertical: 'middle' };
      applyTableBorder(headerRow);

      group.items.forEach((product) => {
        const row = worksheet.addRow([
          product.article_number || '',
          product.name || '',
          Number(product.preis) || 0
        ]);
        row.font = { name: 'Calibri', size: 10 };
        row.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };
        row.getCell(2).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
        row.getCell(3).alignment = { horizontal: 'right', vertical: 'middle' };
        row.getCell(3).numFmt = '#,##0.00 [$€-407]';
        applyTableBorder(row);
      });
    });

    const lastRow = worksheet.lastRow?.number || 1;
    worksheet.pageSetup.printArea = `A1:C${lastRow}`;

    const buffer = await workbook.xlsx.writeBuffer();
    const fileBuffer = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);

    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = layout === 'angebot'
      ? `angebot-preisliste-${dateStamp}.xlsx`
      : `preisliste-a5-${dateStamp}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(fileBuffer);
  } catch (error) {
    console.error('Excel-Export Fehler (Admin Portfolio):', error);
    res.status(500).json({
      success: false,
      message: 'Fehler beim Erstellen der Excel-Preisliste'
    });
  }
});

// @route   POST /api/admin/portfolio/export-margin-report
// @desc    Excel-Margenreport (EK Material vs. VK) exportieren
// @access  Private (Admin only)
router.post('/export-margin-report', async (req, res) => {
  try {
    const validCategories = new Set(['seife', 'werkstuck', 'schmuck', 'druck3d', 'deko', 'bilder', 'plotter', 'serviceleistungen', 'kerzenzubehoer']);
    const categoryLabels = {
      seife: 'Seifen',
      werkstuck: 'Werkstücke',
      schmuck: 'Schmuck',
      druck3d: '3D-Druck',
      deko: 'Deko-Unikate',
      bilder: 'Bilder',
      plotter: 'Plotterarbeiten',
      serviceleistungen: 'Service & Leistungen',
      kerzenzubehoer: 'Kerzenzubehör'
    };
    const categoryOrder = ['seife', 'werkstuck', 'schmuck', 'druck3d', 'deko', 'bilder', 'plotter', 'serviceleistungen', 'kerzenzubehoer'];

    const requestedCategories = Array.isArray(req.body?.categories)
      ? req.body.categories
      : [];

    const categories = requestedCategories
      .map((category) => String(category).trim().toLowerCase())
      .filter((category) => validCategories.has(category));

    const effectiveCategories = categories.length > 0
      ? categories
      : [...categoryOrder];

    const includeServiceLeistungen =
      effectiveCategories.includes('serviceleistungen') ||
      effectiveCategories.includes('kerzenzubehoer');
    const serviceTypeFilter =
      effectiveCategories.includes('kerzenzubehoer') && !effectiveCategories.includes('serviceleistungen')
        ? { serviceType: 'kerzenzubehoer' }
        : {};

    const portfolioCategories = effectiveCategories.filter(
      (category) => category !== 'serviceleistungen' && category !== 'kerzenzubehoer'
    );

    const filter = {};
    if (portfolioCategories.length > 0 && portfolioCategories.length < 4) {
      filter.kategorie = { $in: portfolioCategories };
    }

    const products = portfolioCategories.length > 0
      ? await Portfolio.find(filter)
      .select('_id name preis kategorie article_number')
      .sort({ kategorie: 1, name: 1 })
      .lean()
      : [];

    const serviceLeistungen = includeServiceLeistungen
      ? await ServiceLeistung.find({
        ...serviceTypeFilter,
        isActive: true
      })
        .select('name defaultPrice sku serviceType sortOrder')
        .sort({ sortOrder: 1, name: 1 })
        .lean()
      : [];

    const productIds = products.map((product) => product._id);
    const calculations = productIds.length > 0
      ? await Warenberechnung.find({
        portfolioProdukt: { $in: productIds }
      })
        .select(
          'portfolioProdukt kategorie rohseifeKosten rohseife2Kosten duftoelKosten verpackungKosten zusatzinhaltsstoffeKostenGesamt giesswerkstoffKosten giesszusatzstoffeKostenGesamt giessformKosten vkPreis vkPreisGerundet zwischensummeEK'
        )
        .lean()
      : [];

    const calculationByProductId = new Map(
      calculations.map((calc) => [String(calc.portfolioProdukt), calc])
    );

    const getEkMaterial = (calculation, category) => {
      if (!calculation) return 0;

      if (category === 'werkstuck' || category === 'schmuck') {
        return (
          (Number(calculation.giesswerkstoffKosten) || 0) +
          (Number(calculation.giesszusatzstoffeKostenGesamt) || 0) +
          (Number(calculation.giessformKosten) || 0)
        );
      }

      return (
        (Number(calculation.rohseifeKosten) || 0) +
        (Number(calculation.rohseife2Kosten) || 0) +
        (Number(calculation.duftoelKosten) || 0) +
        (Number(calculation.verpackungKosten) || 0) +
        (Number(calculation.zusatzinhaltsstoffeKostenGesamt) || 0)
      );
    };

    const productRows = products.map((product) => {
      const calc = calculationByProductId.get(String(product._id));
      const ekMaterial = getEkMaterial(calc, product.kategorie);
      const vkPreis = Number(product.preis) || Number(calc?.vkPreisGerundet) || Number(calc?.vkPreis) || 0;
      const margeEuro = vkPreis - ekMaterial;
      const margeProzent = ekMaterial > 0 ? (margeEuro / ekMaterial) * 100 : 0;

      return {
        articleNumber: product.article_number || '',
        name: product.name || '',
        category: product.kategorie || '',
        ekMaterial,
        vkPreis,
        margeEuro,
        margeProzent
      };
    });

    const serviceRows = serviceLeistungen.map((entry) => {
      const vkPreis = Number(entry.defaultPrice) || 0;
      return {
        articleNumber: entry.sku || '',
        name: `${entry.name || ''}${mapServiceTypeLabel(entry.serviceType) ? ` (${mapServiceTypeLabel(entry.serviceType)})` : ''}`,
        category: effectiveCategories.includes('serviceleistungen') ? 'serviceleistungen' : 'kerzenzubehoer',
        ekMaterial: 0,
        vkPreis,
        margeEuro: vkPreis,
        margeProzent: 0
      };
    });

    const rows = [...productRows, ...serviceRows];

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Margenreport');

    worksheet.columns = [
      { key: 'article', width: 16 },
      { key: 'name', width: 42 },
      { key: 'ek', width: 16 },
      { key: 'vk', width: 16 },
      { key: 'margeEuro', width: 14 },
      { key: 'margePercent', width: 12 }
    ];

    const titleRow = worksheet.addRow(['Margenreport (EK Material vs. VK)', '', '', '', '', '']);
    worksheet.mergeCells(`A${titleRow.number}:F${titleRow.number}`);
    titleRow.font = { name: 'Calibri', size: 15, bold: true };

    const dateRow = worksheet.addRow([`Stand: ${new Date().toLocaleDateString('de-DE')}`, '', '', '', '', '']);
    worksheet.mergeCells(`A${dateRow.number}:F${dateRow.number}`);
    dateRow.font = { name: 'Calibri', size: 10, color: { argb: 'FF666666' } };

    worksheet.addRow(['', '', '', '', '', '']);

    categoryOrder
      .filter((category) => effectiveCategories.includes(category))
      .forEach((category) => {
        const categoryRows = rows.filter((row) => row.category === category);
        if (categoryRows.length === 0) return;

        const categoryTitleRow = worksheet.addRow([categoryLabels[category] || category, '', '', '', '', '']);
        worksheet.mergeCells(`A${categoryTitleRow.number}:F${categoryTitleRow.number}`);
        categoryTitleRow.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF1F4E78' } };
        categoryTitleRow.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFEAF2FB' }
        };

        const headerRow = worksheet.addRow(['Artikelnummer', 'Produktname', 'EK Material', 'VK Preis', 'Marge €', 'Marge %']);
        headerRow.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        headerRow.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF1F4E78' }
        };

        categoryRows.forEach((row) => {
          const dataRow = worksheet.addRow([
            row.articleNumber,
            row.name,
            row.ekMaterial,
            row.vkPreis,
            row.margeEuro,
            row.margeProzent
          ]);

          dataRow.getCell(3).numFmt = '#,##0.00 [$€-407]';
          dataRow.getCell(4).numFmt = '#,##0.00 [$€-407]';
          dataRow.getCell(5).numFmt = '#,##0.00 [$€-407]';
          dataRow.getCell(6).numFmt = '0.00" %"';
        });

        worksheet.addRow(['', '', '', '', '', '']);
      });

    const buffer = await workbook.xlsx.writeBuffer();
    const fileBuffer = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `margenreport-ek-vk-${dateStamp}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(fileBuffer);
  } catch (error) {
    console.error('Excel-Export Fehler (Margenreport):', error);
    res.status(500).json({
      success: false,
      message: 'Fehler beim Erstellen des Margenreports'
    });
  }
});

// @route   POST /api/admin/portfolio
// @desc    Neues Portfolio-Produkt erstellen
// @access  Private (Admin only)
router.post('/', async (req, res) => {
  try {
    const {
      kategorie,
      name,
      seife,
      gramm,
      aroma,
      seifenform,
      zusatz,
      optional,
      verpackung,
      giessform,
      giesswerkstoff,
      aktiv,
      reihenfolge,
      preis,
      sale,
      beschreibung,
      zusatzinhaltsstoffe,
      rohseifenKonfiguration,
      abmessungen,
      schmuckDetails,
      druckDetails,
      dekoDetails,
      bildDetails,
      gpsr
    } = req.body;

    console.log('🔍 Portfolio Create Request:', { kategorie, name, giessform, giesswerkstoff });

    // Prüfen ob Name bereits existiert
    const existingProduct = await Portfolio.findOne({ name });
    if (existingProduct) {
      return res.status(400).json({
        success: false,
        message: 'Ein Produkt mit diesem Namen existiert bereits'
      });
    }

    const resolvedCategory = kategorie || 'seife';
    const articleNumber = await generateArticleNumber({ category: resolvedCategory });

    // Neues Produkt erstellen
    const newProduct = new Portfolio({
      kategorie: resolvedCategory,
      article_number: articleNumber,
      name,
      seife: seife || '',
      gramm: Number.isFinite(parseInt(gramm)) ? parseInt(gramm) : undefined,
      aroma: aroma || '',
      seifenform: seifenform || '',
      zusatz: zusatz || '',
      optional: optional || '',
      verpackung: verpackung || '',
      giessform: giessform || null,
      giesswerkstoff: giesswerkstoff || null,
      preis: parseFloat(preis) || 0,
      sale: {
        isOnSale: !!sale?.isOnSale,
        discountPercent: Math.max(0, Math.min(100, Number(sale?.discountPercent) || 0)),
        startsAt: sale?.startsAt ? new Date(sale.startsAt) : null,
        endsAt: sale?.endsAt ? new Date(sale.endsAt) : null
      },
      aktiv: aktiv !== undefined ? aktiv : false,
      reihenfolge: parseInt(reihenfolge) || 0,
      abmessungen: abmessungen || { laenge: 0, breite: 0, hoehe: 0, einheit: 'cm' },
      beschreibung: beschreibung || {
        kurz: '',
        lang: '',
        inhaltsstoffe: '',
        anwendung: '',
        besonderheiten: ''
      },
      zusatzinhaltsstoffe: zusatzinhaltsstoffe || [],
      rohseifenKonfiguration: rohseifenKonfiguration || {
        verwendeZweiRohseifen: false,
        seife2: '',
        gewichtVerteilung: {
          seife1Prozent: 100,
          seife2Prozent: 0
        }
      },
      schmuckDetails: schmuckDetails || {
        schmuckTyp: '',
        material: '',
        oberflaeche: '',
        ringgroesse: '',
        kettenlaenge: 0,
        nickelhaltig: false,
        steinbesatz: ''
      },
      druckDetails: normalizeDruckDetails(druckDetails),
      dekoDetails: normalizeDekoDetails(dekoDetails),
      bildDetails: normalizeBildDetails(bildDetails),
      gpsr: gpsr || {
        verwendungszweck: '',
        warnhinweise: '',
        zielgruppe: '',
        herstellerAbweichend: false,
        herstellerName: '',
        herstellerAnschrift: '',
        herstellerEmail: ''
      },
      bilder: {
        hauptbild: '',
        galerie: [],
        alt_text: ''
      }
    });

    const savedProduct = await newProduct.save();
    
    // Warenberechnung mit Zusatzinhaltsstoffen aktualisieren
    if (zusatzinhaltsstoffe && zusatzinhaltsstoffe.length > 0) {
      try {
        await ZusatzinhaltsstoffeService.aktualisiereWarenberechnung(savedProduct._id);
        console.log('✅ Warenberechnung mit Zusatzinhaltsstoffen aktualisiert für:', savedProduct.name);
      } catch (error) {
        console.warn('⚠️ Warenberechnung-Update fehlgeschlagen:', error.message);
      }
    }

    invalidatePublicPortfolioCache('admin create');

    res.status(201).json({
      success: true,
      message: 'Produkt erfolgreich erstellt',
      data: savedProduct
    });

  } catch (error) {
    console.error('Admin Portfolio Create Error:', error);
    
    if (error.name === 'ValidationError') {
      return res.status(400).json(validierungsAntwort(error));
    }

    res.status(500).json({
      success: false,
      message: 'Fehler beim Erstellen des Produkts'
    });
  }
});

// @route   PUT /api/admin/portfolio/:id
// @desc    Portfolio-Produkt bearbeiten
// @access  Private (Admin only)
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    console.log('📥 PORTFOLIO UPDATE - Komplette Request Body:', JSON.stringify(updateData, null, 2));
    console.log('📥 PORTFOLIO UPDATE - Preis-Wert:', updateData.preis, 'Type:', typeof updateData.preis);

    const product = await Portfolio.findById(id);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Produkt nicht gefunden'
      });
    }

    // Name-Duplikat prüfen
    if (updateData.name && updateData.name !== product.name) {
      const existingProduct = await Portfolio.findOne({ 
        name: updateData.name,
        _id: { $ne: id }
      });
      if (existingProduct) {
        return res.status(400).json({
          success: false,
          message: 'Ein Produkt mit diesem Namen existiert bereits'
        });
      }
    }

    // Daten aktualisieren
    const allowedFields = [
      'name', 'seife', 'gramm', 'aroma', 'seifenform', 
      'zusatz', 'optional', 'verpackung', 'aktiv', 'reihenfolge', 'preis',
      'giesswerkstoff', 'giessform', 'kategorie'
    ];

    allowedFields.forEach(field => {
      if (updateData[field] !== undefined) {
        if (field === 'gramm' || field === 'reihenfolge') {
          const numValue = parseInt(updateData[field]);
          if (!isNaN(numValue)) {
            product[field] = numValue;
          }
        } else if (field === 'preis') {
          const preisValue = parseFloat(updateData[field]);
          if (!isNaN(preisValue)) {
            product[field] = preisValue;
          }
          // Wenn NaN, behalte den alten Wert - setze nichts
        } else if (field === 'giesswerkstoff' || field === 'giessform') {
          // Für Werkstück-Felder: null/undefined-Werte explizit setzen
          product[field] = updateData[field] || undefined;
        } else {
          product[field] = updateData[field];
        }
      }
    });

    if (updateData.sale !== undefined) {
      product.sale = {
        isOnSale: !!updateData.sale?.isOnSale,
        discountPercent: Math.max(0, Math.min(100, Number(updateData.sale?.discountPercent) || 0)),
        startsAt: updateData.sale?.startsAt ? new Date(updateData.sale.startsAt) : null,
        endsAt: updateData.sale?.endsAt ? new Date(updateData.sale.endsAt) : null
      };
    }

    // Abmessungen separat handhaben
    if (updateData.abmessungen) {
      product.abmessungen = {
        laenge: parseFloat(updateData.abmessungen.laenge) || 0,
        breite: parseFloat(updateData.abmessungen.breite) || 0,
        hoehe: parseFloat(updateData.abmessungen.hoehe) || 0,
        durchmesser: parseFloat(updateData.abmessungen.durchmesser) || 0,
        einheit: updateData.abmessungen.einheit || 'cm'
      };
    }

    // Beschreibungsfelder separat handhaben
    if (updateData.beschreibung) {
      product.beschreibung = {
        kurz: updateData.beschreibung.kurz || '',
        lang: updateData.beschreibung.lang || '',
        inhaltsstoffe: updateData.beschreibung.inhaltsstoffe || '',
        anwendung: updateData.beschreibung.anwendung || '',
        besonderheiten: updateData.beschreibung.besonderheiten || ''
      };
    }

    // Schmuck-Details separat handhaben
    if (updateData.schmuckDetails) {
      product.schmuckDetails = {
        schmuckTyp: updateData.schmuckDetails.schmuckTyp || '',
        material: updateData.schmuckDetails.material || '',
        oberflaeche: updateData.schmuckDetails.oberflaeche || '',
        ringgroesse: updateData.schmuckDetails.ringgroesse || '',
        kettenlaenge: parseFloat(updateData.schmuckDetails.kettenlaenge) || 0,
        nickelhaltig: !!updateData.schmuckDetails.nickelhaltig,
        steinbesatz: updateData.schmuckDetails.steinbesatz || ''
      };
    }

    // 3D-Druck-Details separat handhaben
    if (updateData.druckDetails) {
      product.druckDetails = normalizeDruckDetails(updateData.druckDetails);
    }

    // Deko-Details separat handhaben
    if (updateData.dekoDetails) {
      product.dekoDetails = normalizeDekoDetails(updateData.dekoDetails);
    }

    // Bild-Details separat handhaben
    if (updateData.bildDetails) {
      product.bildDetails = normalizeBildDetails(updateData.bildDetails);
    }

    // GPSR-Felder separat handhaben
    if (updateData.gpsr) {
      product.gpsr = {
        verwendungszweck: updateData.gpsr.verwendungszweck || '',
        warnhinweise: updateData.gpsr.warnhinweise || '',
        zielgruppe: updateData.gpsr.zielgruppe || '',
        herstellerAbweichend: !!updateData.gpsr.herstellerAbweichend,
        herstellerName: updateData.gpsr.herstellerName || '',
        herstellerAnschrift: updateData.gpsr.herstellerAnschrift || '',
        herstellerEmail: updateData.gpsr.herstellerEmail || ''
      };
    }

    // Rohseifen-Konfiguration separat handhaben
    if (updateData.rohseifenKonfiguration) {
      console.log('🔧 PORTFOLIO UPDATE - Erhalte Rohseifen-Konfiguration:', updateData.rohseifenKonfiguration);
      product.rohseifenKonfiguration = {
        verwendeZweiRohseifen: updateData.rohseifenKonfiguration.verwendeZweiRohseifen || false,
        seife2: updateData.rohseifenKonfiguration.seife2 || '',
        gewichtVerteilung: {
          seife1Prozent: updateData.rohseifenKonfiguration.gewichtVerteilung?.seife1Prozent || 100,
          seife2Prozent: updateData.rohseifenKonfiguration.gewichtVerteilung?.seife2Prozent || 0
        }
      };
      console.log('🔧 PORTFOLIO UPDATE - Setze Rohseifen-Konfiguration:', product.rohseifenKonfiguration);
    }

    // Zusatzinhaltsstoffe separat handhaben
    if (updateData.zusatzinhaltsstoffe) {
      console.log('🗺 PORTFOLIO UPDATE - Erhalte Zusatzinhaltsstoffe:', updateData.zusatzinhaltsstoffe);
      product.zusatzinhaltsstoffe = updateData.zusatzinhaltsstoffe;
      console.log('🗺 PORTFOLIO UPDATE - Setze Zusatzinhaltsstoffe:', product.zusatzinhaltsstoffe);
    }

    // Gießwerkstoff-Konfiguration separat handhaben
    if (updateData.giesswerkstoffKonfiguration) {
      console.log('🏺 PORTFOLIO UPDATE - Erhalte Gießwerkstoff-Konfiguration:', updateData.giesswerkstoffKonfiguration);
      product.giesswerkstoffKonfiguration = {
        berechnungsFaktor: updateData.giesswerkstoffKonfiguration.berechnungsFaktor || 1.5,
        schwundProzent: updateData.giesswerkstoffKonfiguration.schwundProzent || 5
      };
      console.log('🏺 PORTFOLIO UPDATE - Setze Gießwerkstoff-Konfiguration:', product.giesswerkstoffKonfiguration);
    }

    if (!product.article_number) {
      product.article_number = await generateArticleNumber({ category: product.kategorie || 'seife' });
    }

    const updatedProduct = await product.save();

    // Warenberechnung mit Zusatzinhaltsstoffen aktualisieren
    if (updateData.zusatzinhaltsstoffe !== undefined) {
      try {
        await ZusatzinhaltsstoffeService.aktualisiereWarenberechnung(updatedProduct._id);
        console.log('✅ Warenberechnung mit Zusatzinhaltsstoffen aktualisiert für:', updatedProduct.name);
      } catch (error) {
        console.warn('⚠️ Warenberechnung-Update fehlgeschlagen:', error.message);
      }
    }

    invalidatePublicPortfolioCache('admin update');

    res.json({
      success: true,
      message: 'Produkt erfolgreich aktualisiert',
      data: updatedProduct
    });

  } catch (error) {
    console.error('Admin Portfolio Update Error:', error);
    
    if (error.name === 'ValidationError') {
      return res.status(400).json(validierungsAntwort(error));
    }

    res.status(500).json({
      success: false,
      message: 'Fehler beim Aktualisieren des Produkts'
    });
  }
});

// @route   DELETE /api/admin/portfolio/:id
// @desc    Portfolio-Produkt löschen
// @access  Private (Admin only)
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const product = await Portfolio.findById(id);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Produkt nicht gefunden'
      });
    }

    // Bilder löschen
    if (product.bilder) {
      if (product.bilder.hauptbild) {
        const hauptbildPath = path.join(__dirname, '../../../uploads/products', 
          path.basename(product.bilder.hauptbild));
        if (fs.existsSync(hauptbildPath)) {
          fs.unlinkSync(hauptbildPath);
        }
      }

      if (product.bilder.galerie && product.bilder.galerie.length > 0) {
        product.bilder.galerie.forEach(img => {
          const imagePath = path.join(__dirname, '../../../uploads/products', 
            path.basename(img.url));
          if (fs.existsSync(imagePath)) {
            fs.unlinkSync(imagePath);
          }
        });
      }
    }

    await Portfolio.findByIdAndDelete(id);

    invalidatePublicPortfolioCache('admin delete');

    res.json({
      success: true,
      message: 'Produkt erfolgreich gelöscht'
    });

  } catch (error) {
    console.error('Admin Portfolio Delete Error:', error);
    res.status(500).json({
      success: false,
      message: 'Fehler beim Löschen des Produkts'
    });
  }
});

// @route   POST /api/admin/portfolio/:id/upload-image
// @desc    Bild für Portfolio-Produkt hochladen
// @access  Private (Admin only)
router.post('/:id/upload-image', uploadSingleImage, optimizeMainImage, async (req, res) => {
  console.log('🔄 Admin Image Upload started for product:', req.params.id);
  
  try {
    const { id } = req.params;
    const { alt_text, isHauptbild } = req.body;

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'Keine Bilddatei hochgeladen'
      });
    }

    const product = await Portfolio.findById(id);
    if (!product) {
      fs.unlinkSync(req.file.path);
      return res.status(404).json({
        success: false,
        message: 'Produkt nicht gefunden'
      });
    }

    // Bild als Base64 einlesen
    const imageBuffer = fs.readFileSync(req.file.path);
    const base64Image = imageBuffer.toString('base64');
    const contentType = req.file.mimetype;

    // Temporäre Datei löschen
    try {
      await new Promise(resolve => setTimeout(resolve, 100));
      if (fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
    } catch (unlinkError) {
      console.warn('⚠️ Could not delete temporary file:', unlinkError.message);
    }

    // Bilder-Objekt initialisieren
    if (!product.bilder) {
      product.bilder = {
        hauptbild: '',
        hauptbildData: { data: '', contentType: '' },
        galerie: [],
        alt_text: ''
      };
    }

    if (isHauptbild === 'true') {
      product.bilder.hauptbild = `data:${contentType};base64,${base64Image}`;
      product.bilder.hauptbildData = {
        data: base64Image,
        contentType: contentType
      };
      product.bilder.alt_text = alt_text || '';
    } else {
      product.bilder.galerie.push({
        url: `data:${contentType};base64,${base64Image}`,
        data: base64Image,
        contentType: contentType,
        alt_text: alt_text || ''
      });
    }

    await product.save();

    res.json({
      success: true,
      message: 'Bild erfolgreich hochgeladen',
      data: {
        imageUrl: isHauptbild === 'true' ? product.bilder.hauptbild : product.bilder.galerie[product.bilder.galerie.length - 1].url,
        isHauptbild: isHauptbild === 'true',
        product: product
      }
    });

  } catch (error) {
    console.error('❌ Admin Image Upload Error:', error);
    
    if (req.file && req.file.path) {
      try {
        await new Promise(resolve => setTimeout(resolve, 100));
        if (fs.existsSync(req.file.path)) {
          fs.unlinkSync(req.file.path);
        }
      } catch (cleanupError) {
        console.warn('⚠️ Could not clean up temporary file:', cleanupError.message);
      }
    }
    
    if (isDocumentTooLarge(error)) {
      return res.status(413).json({
        success: false,
        message: 'Die Bilder dieses Produkts sind zusammen zu groß. Bitte kleinere Bilder verwenden oder ein Galeriebild löschen.'
      });
    }

    res.status(500).json({
      success: false,
      message: 'Fehler beim Hochladen des Bildes',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// @route   DELETE /api/admin/portfolio/:id/image/:imageType/:imageIndex?
// @desc    Bild von Portfolio-Produkt löschen
// @access  Private (Admin only)
router.delete('/:id/image/:imageType/:imageIndex?', async (req, res) => {
  try {
    const { id, imageType, imageIndex } = req.params;

    const product = await Portfolio.findById(id);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Produkt nicht gefunden'
      });
    }

    if (!product.bilder) {
      return res.status(404).json({
        success: false,
        message: 'Keine Bilder vorhanden'
      });
    }

    let deletedImagePath = null;

    if (imageType === 'hauptbild') {
      if (product.bilder.hauptbild) {
        deletedImagePath = path.join(__dirname, '../../../uploads/products', 
          path.basename(product.bilder.hauptbild));
        product.bilder.hauptbild = '';
        product.bilder.alt_text = '';
      }
    } else if ((imageType === 'galerie' || imageType === 'gallery') && imageIndex !== undefined) {
      const index = parseInt(imageIndex);
      if (index >= 0 && index < product.bilder.galerie.length) {
        const galerieImage = product.bilder.galerie[index];
        deletedImagePath = path.join(__dirname, '../../../uploads/products', 
          path.basename(galerieImage.url));
        product.bilder.galerie.splice(index, 1);
      } else {
        return res.status(400).json({
          success: false,
          message: 'Ungültiger Galerie-Index'
        });
      }
    } else {
      return res.status(400).json({
        success: false,
        message: 'Ungültiger Bildtyp oder fehlender Index'
      });
    }

    if (deletedImagePath && fs.existsSync(deletedImagePath)) {
      fs.unlinkSync(deletedImagePath);
    }

    await product.save();

    res.json({
      success: true,
      message: 'Bild erfolgreich gelöscht',
      data: product
    });

  } catch (error) {
    console.error('Admin Image Delete Error:', error);
    res.status(500).json({
      success: false,
      message: 'Fehler beim Löschen des Bildes'
    });
  }
});

// SumUp hat keine Artikel-Schnittstelle; Produkte kommen per CSV-Import in den SumUp-Katalog.
// Der Export merkt sich den exportierten Stand, damit beim nächsten Mal nur neue/geänderte Produkte nötig sind.
async function loadSumupRows(req) {
  const includeInactive = req.query.all === '1';
  const includeImages = req.query.images === '1';
  const products = await Portfolio.find(includeInactive ? {} : { aktiv: true })
    .select('name preis sale kategorie article_number beschreibung gramm seife aroma aktiv bilder.hauptbildData.contentType bilder.galerie.contentType')
    .sort({ kategorie: 1, name: 1 })
    .lean();
  const rows = buildSumupRows(products, { imageBaseUrl: `${req.protocol}://${req.get('host')}`, includeImages });
  const state = await SumupExportState.findOne({ key: 'sumup' }).lean();
  const snapshot = state?.items instanceof Map ? Object.fromEntries(state.items) : (state?.items || {});
  return { rows, includeImages, state, snapshot };
}

const snapshotName = (signature) => {
  try { return JSON.parse(signature)[0] || ''; } catch { return ''; }
};

// @route   GET /api/admin/portfolio/export/sumup-status
// @desc    Anzahl neuer/geänderter Produkte seit dem letzten SumUp-Export
// @access  Private (Admin only)
router.get('/export/sumup-status', authenticateToken, async (req, res) => {
  try {
    const { rows, state, snapshot } = await loadSumupRows(req);
    const { neu, geaendert, entfernt } = diffAgainstSnapshot(rows, snapshot);
    res.json({
      success: true,
      data: {
        letzterExport: state?.exportedAt || null,
        neu: neu.map((row) => row.name),
        geaendert: geaendert.map((row) => row.name),
        entfernt: entfernt.map((id) => snapshotName(snapshot[id])).filter(Boolean),
        proKategorie: kategorieUebersicht(rows, snapshot)
      }
    });
  } catch (error) {
    console.error('SumUp Status Error:', error);
    res.status(500).json({ success: false, message: 'SumUp-Status konnte nicht ermittelt werden' });
  }
});

// @route   GET /api/admin/portfolio/export/sumup-csv
// @desc    Portfolio-Produkte als SumUp-Import-CSV exportieren (?nur=aenderungen: nur neue/geänderte seit dem letzten Export;
//          ?kategorien=werkstuck,druck3d: nur diese Kategorien)
// @access  Private (Admin only)
router.get('/export/sumup-csv', authenticateToken, async (req, res) => {
  try {
    const { rows: alleZeilen, includeImages, snapshot } = await loadSumupRows(req);
    const kategorien = parseKategorien(req.query.kategorien);
    const rows = kategorien.length ? alleZeilen.filter((row) => kategorien.includes(row.kategorie)) : alleZeilen;
    const onlyChanges = req.query.nur === 'aenderungen';
    const { neu, geaendert } = diffAgainstSnapshot(rows, snapshot);
    const exportRows = onlyChanges ? [...neu, ...geaendert] : rows;

    await SumupExportState.findOneAndUpdate(
      { key: 'sumup' },
      { $set: { exportedAt: new Date(), items: nextSnapshot(snapshot, rows, kategorien.length > 0) } },
      { upsert: true }
    );

    const filename = `sumup_produkte_${onlyChanges ? 'aenderungen_' : ''}${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Sumup-Rows', String(exportRows.length));
    res.send(toSumupCsv(exportRows, { includeImages }));
  } catch (error) {
    console.error('SumUp CSV Export Error:', error);
    res.status(500).json({ success: false, message: 'Fehler beim CSV-Export' });
  }
});

// @route   GET /api/admin/portfolio/stats  
// @desc    Portfolio-Statistiken abrufen (optimiert)
// @access  Private (Admin only)
router.get('/stats', async (req, res) => {
  try {
    console.log('📊 Loading portfolio stats...');
    const startTime = Date.now();
    
    // 🚀 PERFORMANCE: Alle Stats in einer einzigen Aggregation
    const stats = await Portfolio.aggregate([
      {
        $facet: {
          // Grundzählungen
          counts: [
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                active: { $sum: { $cond: [{ $eq: ['$aktiv', true] }, 1, 0] } },
                inactive: { $sum: { $cond: [{ $eq: ['$aktiv', false] }, 1, 0] } },
                withImages: {
                  $sum: {
                    $cond: [
                      {
                        $or: [
                          { $and: [{ $ne: ['$bilder.hauptbild', null] }, { $ne: ['$bilder.hauptbild', ''] }] },
                          { $gt: [{ $size: { $ifNull: ['$bilder.galerie', []] } }, 0] }
                        ]
                      },
                      1, 0
                    ]
                  }
                }
              }
            }
          ],
          // Seifentypen
          seifenTypes: [
            { $group: { _id: '$seife', count: { $sum: 1 } } },
            { $sort: { count: -1 } }
          ],
          // Aromatypen
          aromaTypes: [
            { $group: { _id: '$aroma', count: { $sum: 1 } } },
            { $sort: { count: -1 } }
          ]
        }
      }
    ]);
    
    const result = stats[0];
    const counts = result.counts[0] || { total: 0, active: 0, inactive: 0, withImages: 0 };
    
    const duration = Date.now() - startTime;
    console.log(`📊 Portfolio stats loaded in ${duration}ms`);

    res.json({
      success: true,
      data: {
        totalProducts: counts.total,
        activeProducts: counts.active,  
        inactiveProducts: counts.inactive,
        productsWithImages: counts.withImages,
        productsWithoutImages: counts.total - counts.withImages,
        seifenTypes: result.seifenTypes,
        aromaTypes: result.aromaTypes
      }
    });
  } catch (error) {
    console.error('Admin Portfolio Stats Error:', error);
    res.status(500).json({
      success: false,
      message: 'Fehler beim Abrufen der Portfolio-Statistiken'
    });
  }
});

// @route   GET /api/admin/portfolio/options
// @desc    Alle Optionen für Portfolio-Verwaltung (Rohseifen, Verpackungen, Duftoele)
// @access  Private (Admin only)  
router.get('/options', async (req, res) => {
  try {
    console.log('📋 Loading portfolio options...');
    const startTime = Date.now();
    
    // Alle Optionen parallel laden
    const [rohseifeData, verpackungData, duftoelData] = await Promise.all([
      require('../../models/Rohseife').find({}),
      require('../../models/Verpackung').find({}),
      require('../../models/Duftoil').find({})
    ]);
    
    const duration = Date.now() - startTime;
    console.log(`📋 Portfolio options loaded in ${duration}ms`);
    
    res.json({
      success: true,
      data: {
        rohseifen: rohseifeData,
        verpackungen: verpackungData,
        duftoele: duftoelData
      }
    });
  } catch (error) {
    console.error('Admin Portfolio Options Error:', error);
    res.status(500).json({
      success: false,
      message: 'Fehler beim Laden der Portfolio-Optionen'
    });
  }
});

// @route   GET /api/admin/portfolio/:id
// @desc    Einzelnes Portfolio-Produkt abrufen
// @access  Private (Admin only)
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    console.log('🔍 Loading single portfolio item:', id);
    
    const product = await Portfolio.findById(id);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Produkt nicht gefunden'
      });
    }
    
    // 🚀 OPTIMIERUNG: Konvertiere Base64-Bilder zu URLs
    const productObj = product.toObject();
    const imageData = { hauptbild: null, galerie: [] };
    
    if (productObj.bilder?.hauptbild) {
      if (productObj.bilder.hauptbild.startsWith('data:image/')) {
        const mimeMatch = productObj.bilder.hauptbild.match(/^data:(image\/\w+);base64,/);
        const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
        imageData.hauptbild = {
          url: `/api/portfolio/${product._id}/image/main`,
          type: mimeType
        };
      } else {
        imageData.hauptbild = productObj.bilder.hauptbild;
      }
    }
    
    if (productObj.bilder?.galerie && productObj.bilder.galerie.length > 0) {
      imageData.galerie = productObj.bilder.galerie.map((img, index) => {
        if (typeof img === 'string' && img.startsWith('data:image/')) {
          const mimeMatch = img.match(/^data:(image\/\w+);base64,/);
          const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
          return {
            url: `/api/portfolio/${product._id}/image/gallery/${index}`,
            type: mimeType
          };
        }
        return img;
      });
    }
    
    productObj.bilder = imageData;
    
    console.log('✅ Portfolio item loaded:', product.name);
    res.json({
      success: true,
      data: productObj
    });
  } catch (error) {
    console.error('Admin Portfolio Item Load Error:', error);
    res.status(500).json({
      success: false,
      message: 'Fehler beim Laden des Portfolio-Produkts'
    });
  }
});

// @route   GET /api/admin/portfolio/export/giessformen-list
// @desc    Liste aller Gießformen für Auswahldialog laden
// @access  Private (Admin only)
router.get('/export/giessformen-list', authenticateToken, async (req, res) => {
  try {
    const giessformen = await Giessform.find({})
      .select('_id inventarnummer name volumenMl')
      .sort({ inventarnummer: 1 })
      .lean();

    res.json({
      success: true,
      data: giessformen.map(form => ({
        id: form._id,
        inventarnummer: form.inventarnummer,
        name: form.name,
        volumenMl: form.volumenMl
      }))
    });
  } catch (error) {
    console.error('Gießformen List Error:', error);
    res.status(500).json({
      success: false,
      message: 'Fehler beim Laden der Gießformen'
    });
  }
});

// @route   POST /api/admin/portfolio/export/giessformen-pdf
// @desc    Ausgewählte Gußformen als PDF für Karteikartenformat exportieren
// @access  Private (Admin only)
router.post('/export/giessformen-pdf', authenticateToken, async (req, res) => {
  try {
    const { selectedIds = [] } = req.body;

    console.log('📋 Gießformen PDF Export: Lade Gießformen...', { selectedIds });

    // Wenn keine IDs, dann alle laden
    const query = selectedIds.length > 0 ? { _id: { $in: selectedIds } } : {};

    const giessformen = await Giessform.find(query)
      .select('inventarnummer name volumenMl')
      .sort({ inventarnummer: 1 })
      .lean();

    if (!giessformen || giessformen.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Keine Gießformen gefunden'
      });
    }

    // PDF-Erzeugung mit DIN A4 Hochkant (210x297mm)
    const doc = new PDFDocument({
      size: 'A4',
      margin: 15
    });

    // Response Headers
    const filename = `giessformen_karteikartenausgabe_${new Date().toISOString().slice(0, 10)}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    // Stream direkt zum Response
    doc.pipe(res);

    // Seitengröße in Punkten (1 Punkt = 1/72 Zoll)
    const pageWidth = doc.page.width;
    const pageHeight = doc.page.height;
    const margin = 15;
    const contentWidth = pageWidth - (2 * margin);
    const contentHeight = pageHeight - (2 * margin);

    // Kartengröße: 3 Spalten × 4 Reihen pro Seite (12 Karten pro Seite)
    const cardWidth = (contentWidth - 10) / 3; // 10 für Abstände zwischen Spalten
    const cardHeight = (contentHeight - 15) / 4; // 15 für Abstände zwischen Reihen

    let cardIndex = 0;

    // Für jede Gießform eine Kartei-Karte zeichnen
    for (const form of giessformen) {
      // Neue Seite, wenn nötig (12 Karten pro Seite bei 3x4 Layout)
      if (cardIndex % 12 === 0 && cardIndex > 0) {
        doc.addPage();
      }

      // Position auf der Seite berechnen (3 Spalten, 4 Reihen)
      const indexOnPage = cardIndex % 12;
      const col = indexOnPage % 3;
      const row = Math.floor(indexOnPage / 3);

      const x = margin + col * (cardWidth + 5);
      const y = margin + row * (cardHeight + 5);

      // Kartei-Hintergrund (leichte Umrandung)
      doc.rect(x, y, cardWidth, cardHeight)
        .stroke();

      // Abstände für Text innerhalb der Karte (nahezu volle Breite nutzen)
      const padding = 2;
      const textWidth = cardWidth - 2 * padding;
      let currentY = y + padding;

      // Inventarnummer (größer, fett)
      doc.fontSize(13).font('Helvetica-Bold');
      doc.text(form.inventarnummer || 'N/A', x + padding, currentY, {
        width: textWidth,
        align: 'center'
      });
      currentY += 18;

      // Name der Gießform
      doc.fontSize(11).font('Helvetica');
      doc.text(form.name || 'Unnamed', x + padding, currentY, {
        width: textWidth,
        align: 'center'
      });
      currentY += 14;

      // Trennlinie
      doc.moveTo(x + padding, currentY + 1)
        .lineTo(x + cardWidth - padding, currentY + 1)
        .stroke();
      currentY += 6;

      // Volumen-Informationen: Label links, Wert groß rechts (füllt Breite besser aus)
      const volumen = form.volumenMl || 0;
      const halbvolumen = (volumen / 2).toFixed(1);
      const dreiviertelvolumen = (volumen / 2 * 3).toFixed(1);
      const labelWidth = Math.floor(textWidth * 0.58);
      const valueWidth = textWidth - labelWidth;
      const valueX = x + padding + labelWidth;

      doc.fontSize(11).font('Helvetica-Bold');
      doc.text('Füllvolumen:', x + padding, currentY, { width: labelWidth, lineBreak: false });
      doc.fontSize(13).font('Helvetica-Bold');
      doc.text(`${volumen} ml`, valueX, currentY, { width: valueWidth, align: 'right' });
      currentY += 17;

      // Extra Abstand: zwei Zeilen zwischen Füllvolumen und den unteren Angaben
      currentY += 12;

      doc.fontSize(11).font('Helvetica-Bold');
      doc.text('Wassermenge:', x + padding, currentY, { width: labelWidth, lineBreak: false });
      doc.fontSize(13).font('Helvetica-Bold');
      doc.text(`${halbvolumen} ml`, valueX, currentY, { width: valueWidth, align: 'right' });
      currentY += 17;

      doc.fontSize(11).font('Helvetica-Bold');
      doc.text('Gießpulver:', x + padding, currentY, { width: labelWidth, lineBreak: false });
      doc.fontSize(13).font('Helvetica-Bold');
      doc.text(`${dreiviertelvolumen} ml`, valueX, currentY, { width: valueWidth, align: 'right' });

      cardIndex++;
    }

    // PDF finalisieren
    doc.end();

    console.log(`✅ Gießformen PDF erstellt: ${giessformen.length} Formen`);

  } catch (error) {
    console.error('Gießformen PDF Export Error:', error);
    res.status(500).json({
      success: false,
      message: 'Fehler beim PDF-Export der Gießformen'
    });
  }
});

// @route   GET /api/admin/portfolio/export/giessformen-pdf (deprecated - kept for compatibility)
// @desc    Alle Gussformen als PDF für Karteikartenformat exportieren (alle)
// @access  Private (Admin only)
router.get('/export/giessformen-pdf', authenticateToken, async (req, res) => {
  try {
    console.log('📋 Gießformen PDF Export: Lade Gießformen...');

    const giessformen = await Giessform.find({})
      .select('inventarnummer name volumenMl')
      .sort({ inventarnummer: 1 })
      .lean();

    if (!giessformen || giessformen.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Keine Gießformen gefunden'
      });
    }

    // PDF-Erzeugung mit DIN A4 Hochkant (210x297mm)
    const doc = new PDFDocument({
      size: 'A4',
      margin: 15
    });

    // Response Headers
    const filename = `giessformen_karteikartenausgabe_${new Date().toISOString().slice(0, 10)}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    // Stream direkt zum Response
    doc.pipe(res);

    // Seitengröße in Punkten (1 Punkt = 1/72 Zoll)
    const pageWidth = doc.page.width;
    const pageHeight = doc.page.height;
    const margin = 15;
    const contentWidth = pageWidth - (2 * margin);
    const contentHeight = pageHeight - (2 * margin);

    // Kartengröße: 3 Spalten × 4 Reihen pro Seite (12 Karten pro Seite)
    const cardWidth = (contentWidth - 10) / 3; // 10 für Abstände zwischen Spalten
    const cardHeight = (contentHeight - 15) / 4; // 15 für Abstände zwischen Reihen

    let cardIndex = 0;

    // Für jede Gießform eine Kartei-Karte zeichnen
    for (const form of giessformen) {
      // Neue Seite, wenn nötig (12 Karten pro Seite bei 3x4 Layout)
      if (cardIndex % 12 === 0 && cardIndex > 0) {
        doc.addPage();
      }

      // Position auf der Seite berechnen (3 Spalten, 4 Reihen)
      const indexOnPage = cardIndex % 12;
      const col = indexOnPage % 3;
      const row = Math.floor(indexOnPage / 3);

      const x = margin + col * (cardWidth + 5);
      const y = margin + row * (cardHeight + 5);

      // Kartei-Hintergrund (leichte Umrandung)
      doc.rect(x, y, cardWidth, cardHeight)
        .stroke();

      // Abstände für Text innerhalb der Karte (nahezu volle Breite nutzen)
      const padding = 2;
      const textWidth = cardWidth - 2 * padding;
      let currentY = y + padding;

      // Inventarnummer (größer, fett)
      doc.fontSize(13).font('Helvetica-Bold');
      doc.text(form.inventarnummer || 'N/A', x + padding, currentY, {
        width: textWidth,
        align: 'center'
      });
      currentY += 18;

      // Name der Gießform
      doc.fontSize(11).font('Helvetica');
      doc.text(form.name || 'Unnamed', x + padding, currentY, {
        width: textWidth,
        align: 'center'
      });
      currentY += 14;

      // Trennlinie
      doc.moveTo(x + padding, currentY + 1)
        .lineTo(x + cardWidth - padding, currentY + 1)
        .stroke();
      currentY += 6;

      // Volumen-Informationen: Label links, Wert groß rechts (füllt Breite besser aus)
      const volumen = form.volumenMl || 0;
      const halbvolumen = (volumen / 2).toFixed(1);
      const dreiviertelvolumen = (volumen / 2 * 3).toFixed(1);
      const labelWidth = Math.floor(textWidth * 0.58);
      const valueWidth = textWidth - labelWidth;
      const valueX = x + padding + labelWidth;

      doc.fontSize(11).font('Helvetica-Bold');
      doc.text('Füllvolumen:', x + padding, currentY, { width: labelWidth, lineBreak: false });
      doc.fontSize(13).font('Helvetica-Bold');
      doc.text(`${volumen} ml`, valueX, currentY, { width: valueWidth, align: 'right' });
      currentY += 17;

      // Extra Abstand: zwei Zeilen zwischen Füllvolumen und den unteren Angaben
      currentY += 12;

      doc.fontSize(11).font('Helvetica-Bold');
      doc.text('Wassermenge:', x + padding, currentY, { width: labelWidth, lineBreak: false });
      doc.fontSize(13).font('Helvetica-Bold');
      doc.text(`${halbvolumen} ml`, valueX, currentY, { width: valueWidth, align: 'right' });
      currentY += 17;

      doc.fontSize(11).font('Helvetica-Bold');
      doc.text('Gießpulver:', x + padding, currentY, { width: labelWidth, lineBreak: false });
      doc.fontSize(13).font('Helvetica-Bold');
      doc.text(`${dreiviertelvolumen} ml`, valueX, currentY, { width: valueWidth, align: 'right' });

      cardIndex++;
    }

    // PDF finalisieren
    doc.end();

    console.log(`✅ Gießformen PDF erstellt: ${giessformen.length} Formen`);

  } catch (error) {
    console.error('Gießformen PDF Export Error:', error);
    res.status(500).json({
      success: false,
      message: 'Fehler beim PDF-Export der Gießformen'
    });
  }
});

module.exports = router;