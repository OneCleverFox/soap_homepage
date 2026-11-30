const Invoice = require('../models/Invoice');
const Order = require('../models/Order');
const Kunde = require('../models/Kunde');
const Product = require('../models/Product');
const InvoiceTemplate = require('../models/InvoiceTemplate');
const Warenberechnung = require('../models/Warenberechnung');
const emailService = require('../services/emailService');
const PDFService = require('../services/PDFService');
const fs = require('fs').promises;
const path = require('path');

class InvoiceService {

  // Alle Rechnungen abrufen
  async getAllInvoices(req, res) {
    try {
      const page = parseInt(req.query.page) || 1;
      const limit = parseInt(req.query.limit) || 20;
      const skip = (page - 1) * limit;
      
      const filter = {};
      
      // Filter nach Status
      if (req.query.status && req.query.status !== 'all') {
        if (req.query.status === 'overdue') {
          // Spezialfilter für überfällige Rechnungen
          filter.status = 'sent';
          filter['dates.dueDate'] = { $lt: new Date() };
        } else {
          filter.status = req.query.status;
        }
      }
      
      // Filter nach Kunde (durchsuche customerData direkt)
      if (req.query.customer) {
        const customerSearch = req.query.customer;
        filter.$or = [
          { 'customer.customerData.firstName': new RegExp(customerSearch, 'i') },
          { 'customer.customerData.lastName': new RegExp(customerSearch, 'i') },
          { 'customer.customerData.company': new RegExp(customerSearch, 'i') },
          { 'customer.customerData.email': new RegExp(customerSearch, 'i') }
        ];
      }
      
      // Filter nach Rechnungsnummer
      if (req.query.invoiceNumber) {
        filter.invoiceNumber = new RegExp(req.query.invoiceNumber, 'i');
      }
      
      // Filter nach Zeitraum
      if (req.query.from || req.query.to) {
        filter['dates.invoiceDate'] = {};
        if (req.query.from) {
          filter['dates.invoiceDate'].$gte = new Date(req.query.from);
        }
        if (req.query.to) {
          filter['dates.invoiceDate'].$lte = new Date(req.query.to);
        }
      }

      console.log('📋 Invoice filter:', JSON.stringify(filter, null, 2));

      const invoices = await Invoice.find(filter)
        .populate('template', 'name')
        .select('invoiceNumber dates.invoiceDate dates.dueDate status amounts.total payment customer.customerData template sequenceNumber order notes.internal emailSent source')
        .sort({ 'dates.invoiceDate': -1 })
        .limit(limit)
        .skip(skip);

      // Auto-Sync: Rechnungen auf bezahlt setzen, wenn verknuepfte Bestellung bezahlt ist.
      const orderIdCandidates = new Set();
      const bestellnummerCandidates = new Set();

      invoices.forEach((invoice) => {
        const orderId = invoice?.order?.orderId;
        const bestellnummer = invoice?.order?.bestellnummer;

        if (orderId) {
          orderIdCandidates.add(String(orderId));
        }

        if (bestellnummer) {
          bestellnummerCandidates.add(String(bestellnummer));
        }

        const internalNote = invoice?.notes?.internal || '';
        const noteMatch = internalNote.match(/Bestellung\s+([A-Z]+-\d+)/i);
        if (noteMatch?.[1]) {
          bestellnummerCandidates.add(noteMatch[1].toUpperCase());
        }
      });

      const orderFilter = { $or: [] };
      if (orderIdCandidates.size > 0) {
        orderFilter.$or.push({ _id: { $in: Array.from(orderIdCandidates) } });
      }
      if (bestellnummerCandidates.size > 0) {
        orderFilter.$or.push({ bestellnummer: { $in: Array.from(bestellnummerCandidates) } });
      }

      let paidOrdersMapById = new Map();
      let paidOrdersMapByBestellnummer = new Map();

      if (orderFilter.$or.length > 0) {
        const linkedOrders = await Order.find(orderFilter)
          .select('_id bestellnummer status zahlung.status zahlung.bezahltAm')
          .lean();

        linkedOrders.forEach((order) => {
          const orderStatus = String(order?.status || '').toLowerCase();
          const paymentStatus = String(order?.zahlung?.status || '').toLowerCase();
          const isPaid =
            orderStatus === 'bezahlt' ||
            paymentStatus === 'bezahlt' ||
            paymentStatus === 'paid' ||
            paymentStatus === 'completed';

          if (!isPaid) {
            return;
          }

          paidOrdersMapById.set(String(order._id), order);
          if (order.bestellnummer) {
            paidOrdersMapByBestellnummer.set(String(order.bestellnummer).toUpperCase(), order);
          }
        });
      }

      const invoiceIdsToAutoMarkPaid = [];

      // Customer-Daten für die Response aufbereiten und überfällige Tage berechnen
      const invoicesWithCustomer = invoices.map((invoice) => {
        let invoiceObj = invoice.toObject();

        const internalNote = invoiceObj?.notes?.internal || '';
        const noteMatch = internalNote.match(/Bestellung\s+([A-Z]+-\d+)/i);
        const candidateBestellnummer = (invoiceObj?.order?.bestellnummer || noteMatch?.[1] || '').toUpperCase();
        const linkedOrder =
          paidOrdersMapById.get(String(invoiceObj?.order?.orderId || '')) ||
          paidOrdersMapByBestellnummer.get(candidateBestellnummer);

        const alreadyPaid =
          String(invoiceObj?.status || '').toLowerCase() === 'paid' ||
          String(invoiceObj?.payment?.status || '').toLowerCase() === 'paid' ||
          Boolean(invoiceObj?.payment?.paidDate);

        if (linkedOrder && !alreadyPaid) {
          invoiceIdsToAutoMarkPaid.push(invoiceObj._id);
          invoiceObj.status = 'paid';
          invoiceObj.payment = {
            ...(invoiceObj.payment || {}),
            status: 'paid',
            paidDate: linkedOrder?.zahlung?.bezahltAm || new Date(),
            paidAmount: Number(invoiceObj?.amounts?.total || 0),
            paymentReference: invoiceObj?.payment?.paymentReference || `Automatisch aus Bestellung ${linkedOrder.bestellnummer || candidateBestellnummer} synchronisiert`
          };
        }

        const isOverdue = invoiceObj.status === 'sent' && invoiceObj.dates.dueDate < new Date();
        const overdueDays = isOverdue ?
          Math.ceil((Date.now() - invoiceObj.dates.dueDate.getTime()) / (1000 * 60 * 60 * 24)) : 0;

        return {
          ...invoiceObj,
          customerName: invoiceObj.customer?.customerData ?
            `${invoiceObj.customer.customerData.firstName || ''} ${invoiceObj.customer.customerData.lastName || ''}`.trim() ||
            invoiceObj.customer.customerData.company || 'Unbekannt'
            : 'Unbekannt',
          customerEmail: invoiceObj.customer?.customerData?.email || '',
          isOverdue,
          overdueDays
        };
      });

      if (invoiceIdsToAutoMarkPaid.length > 0) {
        await Invoice.updateMany(
          { _id: { $in: invoiceIdsToAutoMarkPaid } },
          {
            $set: {
              status: 'paid',
              'payment.status': 'paid',
              'payment.paidDate': new Date()
            }
          }
        );
        console.log(`✅ Auto-Sync: ${invoiceIdsToAutoMarkPaid.length} Rechnungen auf bezahlt gesetzt`);
      }

      const total = await Invoice.countDocuments(filter);

      console.log(`✅ ${invoices.length} Rechnungen gefunden (Filter: ${req.query.status || 'all'})`);

      res.json({
        success: true,
        data: {
          invoices: invoicesWithCustomer,
          totalCount: total,
          pagination: {
            current: page,
            pages: Math.ceil(total / limit),
            total,
            limit
          }
        }
      });
    } catch (error) {
      console.error('Fehler beim Abrufen der Rechnungen:', error);
      res.status(500).json({
        success: false,
        message: 'Fehler beim Abrufen der Rechnungen',
        error: error.message
      });
    }
  }

  // Rechnungsstatistiken abrufen
  async getInvoiceStats(req, res) {
    try {
      console.log('📊 [INVOICE STATS] Starting stats calculation...');
      const year = req.query.year === undefined ? null : Number(req.query.year);
      if (year !== null && (!Number.isInteger(year) || year < 2000 || year > 2100)) {
        return res.status(400).json({ success: false, message: 'Ungültiges Geschäftsjahr' });
      }
      const yearFilter = year === null ? {} : {
        $expr: {
          $and: [
            { $gte: [{ $ifNull: ['$payment.paidDate', '$dates.invoiceDate'] }, new Date(Date.UTC(year, 0, 1))] },
            { $lt: [{ $ifNull: ['$payment.paidDate', '$dates.invoiceDate'] }, new Date(Date.UTC(year + 1, 0, 1))] }
          ]
        }
      };
      
      const totalInvoices = await Invoice.countDocuments(yearFilter);
      console.log('📊 [INVOICE STATS] Total invoices:', totalInvoices);
      
      const aggregateResults = await Invoice.aggregate([
        { $match: yearFilter },
        {
          $addFields: {
            isPaidInvoice: {
              $or: [
                { $eq: ['$status', 'paid'] },
                { $eq: ['$payment.status', 'paid'] },
                { $ne: [{ $ifNull: ['$payment.paidDate', null] }, null] }
              ]
            }
          }
        },
        {
          $group: {
            _id: null,
            totalAmount: { $sum: '$amounts.total' },
            pendingAmount: { 
              $sum: {
                $cond: [
                  { $not: ['$isPaidInvoice'] },
                  '$amounts.total',
                  0
                ]
              }
            },
            paidAmount: { 
              $sum: {
                $cond: [
                  '$isPaidInvoice',
                  '$amounts.total',
                  0
                ]
              }
            }
          }
        }
      ]);

      const stats = aggregateResults[0] || {
        totalAmount: 0,
        pendingAmount: 0,
        paidAmount: 0
      };
      
      console.log('📊 [INVOICE STATS] Aggregated stats:', stats);

      // Materialkosten und Pauschale (Gemeinkosten) berechnen
      let totalMaterialCosts = 0;
      let totalPauschale = 0;
      let paidMaterialCosts = 0;
      let paidPauschale = 0;

      try {
        // Alle Rechnungen laden; Produkte stehen i.d.R. direkt in invoice.items.
        const allInvoices = await Invoice.find(yearFilter).populate('order.orderId');
        console.log('📊 [INVOICE STATS] Found invoices:', allInvoices.length);

        const escapeRegex = (value = '') => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

        for (const invoice of allInvoices) {
          const isPaidInvoice = invoice?.status === 'paid'
            || invoice?.payment?.status === 'paid'
            || Boolean(invoice?.payment?.paidDate);

          const invoiceItems = Array.isArray(invoice.items) ? invoice.items : [];
          let sourceItems = invoiceItems.map((item) => ({
            productId: item.productId,
            quantity: item.quantity || 1,
            productName: item?.productData?.name || ''
          }));

          // Fallback für Legacy-Rechnungen ohne items-Snapshot
          if (sourceItems.length === 0) {
            const orderItems = invoice?.order?.orderId?.artikel || [];
            sourceItems = orderItems.map((item) => ({
              productId: item.produktId,
              quantity: item.menge || 1,
              productName: item?.produktSnapshot?.name || ''
            }));
          }

          if (sourceItems.length === 0) {
            continue;
          }

          for (const sourceItem of sourceItems) {
            let warenberechnung = null;

            if (sourceItem.productId) {
              warenberechnung = await Warenberechnung.findOne({
                portfolioProdukt: sourceItem.productId
              }).exec();
            }

            // Fallback-Matching über Produktname für Positionen ohne productId
            if (!warenberechnung && sourceItem.productName) {
              warenberechnung = await Warenberechnung.findOne({
                produktName: new RegExp(`^${escapeRegex(sourceItem.productName)}$`, 'i')
              }).exec();
            }

            if (!warenberechnung) {
              continue;
            }

            const quantity = sourceItem.quantity || 1;
            const mat = (warenberechnung.zwischensummeEK || 0) * quantity;
            const pauschal = (warenberechnung.pauschale || 0) * quantity;

            totalMaterialCosts += mat;
            totalPauschale += pauschal;

            if (isPaidInvoice) {
              paidMaterialCosts += mat;
              paidPauschale += pauschal;
            }
          }
        }
      } catch (err) {
        console.error('Fehler beim Berechnen der Materialkosten:', err);
      }

      // Netto-Gewinn Varianten:
      // 1. Nur Material: Gesamtumsatz - Materialkosten
      const nettoGewinnMaterial = stats.totalAmount - totalMaterialCosts;
      
      // 2. Mit Gemeinkosten: Gesamtumsatz - Pauschale (=Material × Faktor)
      const nettoGewinnMitGemeinkosten = stats.totalAmount - totalPauschale;

      // Paid-basierte Varianten: nur aus tatsächlichen Einnahmen (bezahlte Rechnungen)
      const nettoGewinnMaterialPaid = stats.paidAmount - paidMaterialCosts;
      const nettoGewinnMitGemeinkostenPaid = stats.paidAmount - paidPauschale;
      
      console.log('📊 [INVOICE STATS] Material costs:', totalMaterialCosts);
      console.log('📊 [INVOICE STATS] Pauschale (GK):', totalPauschale);
      console.log('📊 [INVOICE STATS] Paid material costs:', paidMaterialCosts);
      console.log('📊 [INVOICE STATS] Paid pauschale (GK):', paidPauschale);
      console.log('📊 [INVOICE STATS] Netto profit (material only):', nettoGewinnMaterial);
      console.log('📊 [INVOICE STATS] Netto profit (with GK):', nettoGewinnMitGemeinkosten);
      console.log('📊 [INVOICE STATS] Netto profit paid (material only):', nettoGewinnMaterialPaid);
      console.log('📊 [INVOICE STATS] Netto profit paid (with GK):', nettoGewinnMitGemeinkostenPaid);

      res.json({
        success: true,
        data: {
          totalInvoices,
          totalAmount: stats.totalAmount,
          pendingAmount: stats.pendingAmount,
          paidAmount: stats.paidAmount,
          materialCosts: Math.round(totalMaterialCosts * 100) / 100,
          paidMaterialCosts: Math.round(paidMaterialCosts * 100) / 100,
          paidPauschale: Math.round(paidPauschale * 100) / 100,
          nettoGewinnMaterial: Math.round(nettoGewinnMaterial * 100) / 100,
          nettoGewinnMitGemeinkosten: Math.round(nettoGewinnMitGemeinkosten * 100) / 100,
          nettoGewinnMaterialPaid: Math.round(nettoGewinnMaterialPaid * 100) / 100,
          nettoGewinnMitGemeinkostenPaid: Math.round(nettoGewinnMitGemeinkostenPaid * 100) / 100
        }
      });
    } catch (error) {
      console.error('Fehler beim Abrufen der Rechnungsstatistiken:', error);
      res.status(500).json({
        success: false,
        message: 'Fehler beim Abrufen der Rechnungsstatistiken',
        error: error.message
      });
    }
  }

  // Einzelne Rechnung abrufen
  async getInvoiceById(req, res) {
    try {
      const { id } = req.params;
      
      const invoice = await Invoice.findById(id)
        .populate('customer.customerId', 'vorname nachname firma email telefon')
        .populate('template', 'name');
      
      if (!invoice) {
        return res.status(404).json({
          success: false,
          message: 'Rechnung nicht gefunden'
        });
      }
      
      res.json({
        success: true,
        data: invoice
      });
    } catch (error) {
      console.error('Fehler beim Abrufen der Rechnung:', error);
      res.status(500).json({
        success: false,
        message: 'Fehler beim Abrufen der Rechnung',
        error: error.message
      });
    }
  }

  // Neue Rechnung erstellen
  async createInvoice(req, res) {
    try {
      const {
        customerId,
        customerData,
        items,
        shippingCost = 0,
        includeVat,
        paymentMethod,
        deliveryDate,
        notes,
        templateId,
        sendEmailToCustomer = false
      } = req.body;

      // Validierung
      if (!items || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Mindestens ein Artikel ist erforderlich'
        });
      }

      // Nächste Rechnungsnummer generieren
      const { invoiceNumber, sequenceNumber } = await Invoice.getNextInvoiceNumber();

      // Kunden-Informationen verarbeiten
      let customer = { customerData: {} };
      
      if (customerId) {
        // Bestehender Kunde
        const existingCustomer = await Kunde.findById(customerId);
        if (!existingCustomer) {
          return res.status(404).json({
            success: false,
            message: 'Kunde nicht gefunden'
          });
        }
        customer.customerId = customerId;
        customer.customerData = {
          salutation: existingCustomer.anrede,
          firstName: existingCustomer.vorname,
          lastName: existingCustomer.nachname,
          company: existingCustomer.firma,
          street: existingCustomer.adresse.strasse,
          postalCode: existingCustomer.adresse.plz,
          city: existingCustomer.adresse.stadt,
          country: existingCustomer.adresse.land || 'Deutschland',
          email: existingCustomer.email,
          phone: existingCustomer.telefon
        };
      } else if (customerData) {
        // Neue Kundendaten
        customer.customerData = {
          salutation: customerData.salutation || 'Herr',
          firstName: customerData.firstName || '',
          lastName: customerData.lastName || '',
          company: customerData.company || '',
          street: customerData.street,
          postalCode: customerData.postalCode,
          city: customerData.city,
          country: customerData.country || 'Deutschland',
          email: customerData.email || '',
          phone: customerData.phone || ''
        };
      } else {
        return res.status(400).json({
          success: false,
          message: 'Kunden-Informationen sind erforderlich'
        });
      }

      // Artikel verarbeiten
      const processedItems = [];
      for (const item of items) {
        let productData = {
          name: item.name || 'Unbekanntes Produkt',
          description: item.description || '',
          sku: item.sku || '',
          category: item.category || ''
        };

        // Falls Produkt-ID vorhanden, Daten aus DB laden
        if (item.productId) {
          const product = await Product.findById(item.productId);
          if (product) {
            productData = {
              name: product.name,
              description: product.beschreibung,
              sku: product.sku || product._id.toString(),
              category: product.kategorie
            };
          }
        }

        processedItems.push({
          productId: item.productId || null,
          serviceLeistungId: item.serviceLeistungId || null,
          productData,
          quantity: item.quantity,
          unitPrice: parseFloat(item.unitPrice),
          total: item.quantity * parseFloat(item.unitPrice)
        });
      }

      // Template laden für Steuer-Einstellungen
      let template = null;
      let isSmallBusiness = false;
      
      if (templateId) {
        template = await InvoiceTemplate.findById(templateId);
        if (template) {
          isSmallBusiness = template.companyInfo?.isSmallBusiness || false;
        }
      }

      // Beträge berechnen
      const subtotal = processedItems.reduce((sum, item) => sum + item.total, 0);
      const shippingCostNum = parseFloat(shippingCost) || 0;
      const shouldApplyVat = !isSmallBusiness && Boolean(includeVat);
      const vatAmount = shouldApplyVat ? (subtotal + shippingCostNum) * 0.19 : 0;
      const total = subtotal + shippingCostNum + vatAmount;
      
      // Fälligkeitsdatum berechnen (30 Tage nach Rechnungsdatum)
      const invoiceDate = new Date();
      const dueDate = new Date(invoiceDate);
      dueDate.setDate(dueDate.getDate() + 30);

      // Neue Rechnung erstellen
      const invoice = new Invoice({
        invoiceNumber,
        sequenceNumber,
        customer,
        items: processedItems,
        amounts: {
          subtotal: subtotal,
          shippingCost: shippingCostNum,
          vatAmount: vatAmount,
          vatRate: shouldApplyVat ? 19 : 0,
          displayVat: shouldApplyVat,
          total: total
        },
        dates: {
          invoiceDate: invoiceDate,
          dueDate: dueDate,
          deliveryDate: deliveryDate ? new Date(deliveryDate) : null
        },
        payment: {
          method: paymentMethod || 'pending'
        },
        template: templateId || null,
        tax: {
          isSmallBusiness,
          vatExempt: !shouldApplyVat
        },
        status: 'sent', // Manuell erstellte Rechnungen sind direkt 'versendet', nicht 'draft'
        notes: {
          internal: notes?.internal || '',
          customer: notes?.customer || ''
        }
      });

      // Speichern (automatische Berechnung erfolgt im pre-save Hook)
      await invoice.save();

      // Populate für Antwort
      const savedInvoice = await Invoice.findById(invoice._id)
        .populate('customer.customerId', 'vorname nachname firma')
        .populate('template', 'name');

      // ⚡ BESTANDSVERWALTUNG: Artikel automatisch vom Bestand abbuchen
      console.log(`📦 [BESTAND] Buche Artikel für Rechnung ${invoiceNumber} aus...`);
      const Bestand = require('../models/Bestand');
      const Bewegung = require('../models/Bewegung');
      
      for (const item of processedItems) {
        if (item.productId) {
          try {
            // Finde Bestand für dieses Produkt
            const bestand = await Bestand.findOne({
              artikelId: item.productId,
              typ: 'produkt'
            });

            if (bestand) {
              const alteMenge = bestand.menge;
              const neueMenge = Math.max(0, alteMenge - item.quantity);
              
              // Bestand aktualisieren
              bestand.menge = neueMenge;
              bestand.letzteAenderung = new Date();
              await bestand.save();

              // Bewegung protokollieren
              const bewegung = new Bewegung({
                typ: 'ausgang',
                bestandId: bestand._id,
                artikel: {
                  typ: 'produkt',
                  artikelId: item.productId,
                  name: item.productData.name
                },
                menge: item.quantity,
                einheit: bestand.einheit || 'Stück',
                bestandVorher: alteMenge,
                bestandNachher: neueMenge,
                grund: 'Verkauf (Rechnung)',
                referenz: {
                  typ: 'rechnung',
                  id: savedInvoice._id
                },
                notizen: `Ausgebucht für Rechnung ${invoiceNumber} - ${item.productData.name}`,
                userId: req.user?.userId || req.user?.id || 'System'
              });
              await bewegung.save();

              console.log(`✅ [BESTAND] ${item.productData.name}: ${alteMenge} → ${neueMenge} (${item.quantity} ausgebucht)`);
            } else {
              console.warn(`⚠️ [BESTAND] Kein Bestand gefunden für Produkt-ID: ${item.productId} (${item.productData.name})`);
            }
          } catch (bestandError) {
            console.error(`❌ [BESTAND] Fehler beim Ausbuchen von ${item.productData.name}:`, bestandError);
            // Fehler bei Bestandsbuchung sollte Rechnungserstellung nicht blockieren
          }
        }
      }

      // E-Mail an Kunden versenden, falls gewünscht
      if (sendEmailToCustomer && customer.customerData.email) {
        try {
          console.log(`📧 Sende Rechnung ${invoiceNumber} per E-Mail an ${customer.customerData.email}`);
          
          // PDF der Rechnung generieren (verwende downloadInvoicePDF Logik)
          let pdfBuffer = null;
          try {
            // Template laden
            let template;
            if (savedInvoice.template && savedInvoice.template._id) {
              template = await InvoiceTemplate.findById(savedInvoice.template._id);
            }
            if (!template) {
              template = await InvoiceTemplate.findOne({ isDefault: true });
            }
            
            // Bestellung-Format für PDF-Service vorbereiten
            const bestellungData = {
              bestellnummer: savedInvoice.invoiceNumber,
              bestelldatum: savedInvoice.dates?.invoiceDate ? new Date(savedInvoice.dates.invoiceDate).toISOString() : new Date().toISOString(),
              faelligkeitsdatum: savedInvoice.dates?.dueDate ? new Date(savedInvoice.dates.dueDate).toISOString() : null,
              kundennummer: customer.customerId?.kundennummer || `K-${customer.customerId?._id?.toString().slice(-6) || 'MANUAL'}`,
              besteller: {
                vorname: customer.customerData.firstName || '',
                nachname: customer.customerData.lastName || '',
                firma: customer.customerData.company || '',
                email: customer.customerData.email || '',
                adresse: {
                  strasse: customer.customerData.street || '',
                  plz: customer.customerData.postalCode || '',
                  stadt: customer.customerData.city || ''
                }
              },
              rechnungsadresse: {
                vorname: customer.customerData.firstName || '',
                nachname: customer.customerData.lastName || '',
                firma: customer.customerData.company || '',
                strasse: (customer.customerData.street || '').split(' ')[0] || '',
                hausnummer: (customer.customerData.street || '').split(' ').slice(1).join(' ') || '',
                plz: customer.customerData.postalCode || '',
                stadt: customer.customerData.city || '',
                land: customer.customerData.country || 'Deutschland'
              },
              artikel: savedInvoice.items.map(item => ({
                name: item.productData?.name || item.name || 'Produktname fehlt',
                beschreibung: item.productData?.description || item.description || '',
                sku: item.productData?.sku || '',
                menge: item.quantity,
                preis: item.unitPrice,
                einzelpreis: item.unitPrice,
                gesamtpreis: item.total
              })),
              gesamtsumme: savedInvoice.amounts.total,
              zahlungsmethode: savedInvoice.payment.method || 'Überweisung'
            };

            // MwSt-Berechnung basierend auf Template
            const isSmallBusiness = template?.companyInfo?.isSmallBusiness || false;
            if (isSmallBusiness) {
              bestellungData.nettosumme = savedInvoice.amounts.total;
              bestellungData.mwst = 0;
            } else {
              bestellungData.nettosumme = savedInvoice.amounts.total / 1.19;
              bestellungData.mwst = savedInvoice.amounts.total - bestellungData.nettosumme;
            }

            pdfBuffer = await PDFService.generateInvoicePDF(bestellungData, template);
          } catch (pdfError) {
            console.warn('⚠️ PDF-Generierung fehlgeschlagen, E-Mail wird ohne PDF versendet:', pdfError.message);
          }

          // E-Mail versenden
          const emailResult = await emailService.sendInvoiceEmail(
            customer.customerData.email,
            savedInvoice,
            pdfBuffer
          );

          if (emailResult.success) {
            console.log(`✅ E-Mail erfolgreich versendet an ${customer.customerData.email}`);
          } else {
            console.warn(`⚠️ E-Mail-Versand fehlgeschlagen: ${emailResult.error}`);
          }
        } catch (emailError) {
          console.error('❌ Fehler beim E-Mail-Versand:', emailError);
          // Fehler beim E-Mail-Versand sollte die Rechnungserstellung nicht blockieren
        }
      }

      res.status(201).json({
        success: true,
        message: `Rechnung ${invoiceNumber} erfolgreich erstellt${sendEmailToCustomer && customer.customerData.email ? ' und per E-Mail versendet' : ''}`,
        data: savedInvoice
      });

    } catch (error) {
      console.error('Fehler beim Erstellen der Rechnung:', error);
      
      // Spezielle Behandlung für Duplikate
      if (error.code === 11000) {
        return res.status(409).json({
          success: false,
          message: 'Rechnungsnummer bereits vorhanden',
          error: 'Duplicate key error'
        });
      }

      res.status(500).json({
        success: false,
        message: 'Fehler beim Erstellen der Rechnung',
        error: error.message
      });
    }
  }

  // Rechnung abrufen
  async getInvoiceById(req, res) {
    try {
      const { id } = req.params;

      const invoice = await Invoice.findById(id)
        .populate('customer.customerId', 'vorname nachname firma email telefon')
        .populate('template', 'name companyInfo');

      if (!invoice) {
        return res.status(404).json({
          success: false,
          message: 'Rechnung nicht gefunden'
        });
      }

      res.json({
        success: true,
        data: invoice
      });

    } catch (error) {
      console.error('Fehler beim Abrufen der Rechnung:', error);
      res.status(500).json({
        success: false,
        message: 'Fehler beim Abrufen der Rechnung',
        error: error.message
      });
    }
  }

  // Rechnung aktualisieren
  async updateInvoice(req, res) {
    try {
      const { id } = req.params;
      const updateData = req.body;

      // Keine Änderung der Rechnungsnummer erlaubt
      delete updateData.invoiceNumber;
      delete updateData.sequenceNumber;

      // Immer aus Menge und Einzelpreis neu berechnen, damit 0,00-Positionen korrekt sind.
      if (updateData.items && Array.isArray(updateData.items)) {
        updateData.items = updateData.items.map(item => {
          const quantity = Number(item.quantity) || 0;
          const unitPrice = Number(item.unitPrice) || 0;

          return {
            ...item,
            quantity,
            unitPrice,
            total: quantity * unitPrice
          };
        });

        // Berechne amounts neu wenn items geändert wurden
        const subtotal = updateData.items.reduce((sum, item) => sum + (item.total || 0), 0);
        const shippingCost = updateData.amounts?.shippingCost || 0;
        const vatRate = updateData.amounts?.vatRate || 0;
        const displayVat = updateData.amounts?.displayVat !== false;
        
        const vatAmount = displayVat ? (subtotal * vatRate / 100) : 0;
        const total = subtotal + shippingCost + vatAmount;

        if (!updateData.amounts) {
          updateData.amounts = {};
        }
        updateData.amounts.subtotal = subtotal;
        updateData.amounts.vatAmount = vatAmount;
        updateData.amounts.total = total;
      }

      const invoice = await Invoice.findByIdAndUpdate(
        id,
        updateData,
        { new: true, runValidators: true }
      ).populate('customer.customerId', 'vorname nachname firma')
       .populate('template', 'name');

      if (!invoice) {
        return res.status(404).json({
          success: false,
          message: 'Rechnung nicht gefunden'
        });
      }

      res.json({
        success: true,
        message: 'Rechnung erfolgreich aktualisiert',
        data: invoice
      });

    } catch (error) {
      console.error('Fehler beim Aktualisieren der Rechnung:', error);
      res.status(500).json({
        success: false,
        message: 'Fehler beim Aktualisieren der Rechnung',
        error: error.message
      });
    }
  }

  // Rechnung Status ändern
  async updateInvoiceStatus(req, res) {
    try {
      const { id } = req.params;
      const { status, paidDate, paidAmount, paymentReference } = req.body;

      const updateData = { status };

      // Zusätzliche Felder für bezahlt Status
      if (status === 'paid') {
        updateData['payment.method'] = 'bar'; // oder die ursprüngliche Zahlungsmethode
        updateData['payment.paidDate'] = paidDate || new Date();
        if (paidAmount) updateData['payment.paidAmount'] = paidAmount;
        if (paymentReference) updateData['payment.paymentReference'] = paymentReference;
      }

      // 🔄 Felder komplett zurücksetzen wenn Status auf 'sent' gesetzt wird (unbezahlt)
      if (status === 'sent') {
        updateData['payment.method'] = 'pending';
        updateData['payment.paidDate'] = null;
        updateData['payment.paidAmount'] = 0;
        updateData['payment.paymentReference'] = null;
      }

      const invoice = await Invoice.findByIdAndUpdate(
        id,
        updateData,
        { new: true, runValidators: true }
      );

      if (!invoice) {
        return res.status(404).json({
          success: false,
          message: 'Rechnung nicht gefunden'
        });
      }

      // 🔄 Synchronisation: Wenn Rechnung als bezahlt markiert wird, auch Bestellung aktualisieren
      if (status === 'paid' && invoice.order?.orderId) {
        try {
          const Order = require('../models/Order');
          const order = await Order.findById(invoice.order.orderId);
          
          if (order) {
            console.log('💰 Rechnung als bezahlt markiert - aktualisiere Bestellung:', order.bestellnummer);
            
            // Bestellung nur aktualisieren wenn noch nicht bezahlt
            if (order.status !== 'bezahlt') {
              order.status = 'bezahlt';
              if (!order.zahlung) order.zahlung = {};
              order.zahlung.status = 'bezahlt';
              order.zahlung.bezahltAm = new Date();
              
              // Status-Verlauf hinzufügen
              if (!order.statusVerlauf) order.statusVerlauf = [];
              order.statusVerlauf.push({
                status: 'bezahlt',
                zeitpunkt: new Date(),
                notiz: 'Automatisch aktualisiert durch Rechnung als bezahlt markieren',
                bearbeiter: 'System'
              });
              
              await order.save();
              console.log('✅ Bestellung erfolgreich auf "bezahlt" gesetzt');
            }
          }
        } catch (orderError) {
          console.error('⚠️ Fehler beim Aktualisieren der Bestellung:', orderError);
          // Nicht abbrechen - Rechnung wurde bereits aktualisiert
        }
      }

      // 🔄 NEUE LOGIK: Wenn Rechnung als unbezahlt markiert wird, Bestellung zurücksetzen
      if (status === 'sent' && invoice.order?.orderId) {
        try {
          const Order = require('../models/Order');
          const order = await Order.findById(invoice.order.orderId);
          
          if (order && order.status === 'bezahlt') {
            console.log('🔙 Rechnung als unbezahlt markiert - setze Bestellung zurück:', order.bestellnummer);
            
            // Bestellung auf Status vor Bezahlung zurücksetzen
            order.status = 'bestaetigt'; // oder 'neu' je nach Präferenz
            if (!order.zahlung) order.zahlung = {};
            order.zahlung.status = 'pending';
            order.zahlung.bezahltAm = null;
            
            // Status-Verlauf hinzufügen
            if (!order.statusVerlauf) order.statusVerlauf = [];
            order.statusVerlauf.push({
              status: 'bestaetigt',
              zeitpunkt: new Date(),
              notiz: 'Automatisch zurückgesetzt durch Rechnung als unbezahlt markieren',
              bearbeiter: 'System'
            });
            
            await order.save();
            console.log('✅ Bestellung erfolgreich auf "bestaetigt" zurückgesetzt');
          }
        } catch (orderError) {
          console.error('⚠️ Fehler beim Zurücksetzen der Bestellung:', orderError);
          // Nicht abbrechen - Rechnung wurde bereits aktualisiert
        }
      }

      res.json({
        success: true,
        message: `Rechnung status auf "${status}" geändert`,
        data: invoice
      });

    } catch (error) {
      console.error('Fehler beim Ändern des Rechnung-Status:', error);
      res.status(500).json({
        success: false,
        message: 'Fehler beim Ändern des Rechnung-Status',
        error: error.message
      });
    }
  }

  // Dashboard Statistiken
  async getDashboardStats(req, res) {
    try {
      const currentYear = new Date().getFullYear();
      const currentMonth = new Date().getMonth();
      const startOfYear = new Date(currentYear, 0, 1);
      const startOfMonth = new Date(currentYear, currentMonth, 1);

      const [
        totalInvoices,
        yearInvoices,
        monthInvoices,
        totalRevenue,
        yearRevenue,
        monthRevenue,
        unpaidInvoices,
        overdueInvoices
      ] = await Promise.all([
        Invoice.countDocuments(),
        Invoice.countDocuments({ 'dates.invoiceDate': { $gte: startOfYear } }),
        Invoice.countDocuments({ 'dates.invoiceDate': { $gte: startOfMonth } }),
        Invoice.aggregate([
          { $group: { _id: null, total: { $sum: '$amounts.total' } } }
        ]),
        Invoice.aggregate([
          { $match: { 'dates.invoiceDate': { $gte: startOfYear } } },
          { $group: { _id: null, total: { $sum: '$amounts.total' } } }
        ]),
        Invoice.aggregate([
          { $match: { 'dates.invoiceDate': { $gte: startOfMonth } } },
          { $group: { _id: null, total: { $sum: '$amounts.total' } } }
        ]),
        Invoice.countDocuments({ status: { $in: ['sent', 'overdue'] } }),
        Invoice.countDocuments({ 
          status: { $ne: 'paid' }, 
          'dates.dueDate': { $lt: new Date() } 
        })
      ]);

      res.json({
        success: true,
        data: {
          invoices: {
            total: totalInvoices,
            thisYear: yearInvoices,
            thisMonth: monthInvoices,
            unpaid: unpaidInvoices,
            overdue: overdueInvoices
          },
          revenue: {
            total: totalRevenue[0]?.total || 0,
            thisYear: yearRevenue[0]?.total || 0,
            thisMonth: monthRevenue[0]?.total || 0
          }
        }
      });

    } catch (error) {
      console.error('Fehler beim Abrufen der Dashboard-Statistiken:', error);
      res.status(500).json({
        success: false,
        message: 'Fehler beim Abrufen der Dashboard-Statistiken',
        error: error.message
      });
    }
  }

  // Rechnung löschen (Admin-Berechtigung erforderlich)
  async deleteInvoice(req, res) {
    try {
      const { id } = req.params;

      const invoice = await Invoice.findById(id);
      if (!invoice) {
        return res.status(404).json({
          success: false,
          message: 'Rechnung nicht gefunden'
        });
      }

      // Admin kann alle Rechnungen löschen
      // Warnung für bereits versendete Rechnungen
      let warningMessage = '';
      if (invoice.status !== 'draft') {
        warningMessage = ' (Achtung: Diese Rechnung war bereits versendet!)';
      }

      await Invoice.findByIdAndDelete(id);

      res.json({
        success: true,
        message: `Rechnung erfolgreich gelöscht${warningMessage}`
      });

    } catch (error) {
      console.error('Fehler beim Löschen der Rechnung:', error);
      res.status(500).json({
        success: false,
        message: 'Fehler beim Löschen der Rechnung',
        error: error.message
      });
    }
  }

  // Bestehende Rechnung per E-Mail an den hinterlegten Kunden senden
  async sendInvoiceEmailById(req, res) {
    try {
      const { id } = req.params;

      const invoice = await Invoice.findById(id)
        .populate('customer.customerId', 'vorname nachname firma email telefon kundennummer adresse')
        .populate('template', 'name companyInfo');

      if (!invoice) {
        return res.status(404).json({
          success: false,
          message: 'Rechnung nicht gefunden'
        });
      }

      const customerEmail = invoice.customer?.customerData?.email;
      if (!customerEmail) {
        return res.status(400).json({
          success: false,
          message: 'Für diese Rechnung ist keine Kunden-E-Mail hinterlegt'
        });
      }

      const previouslySent = Boolean(invoice.emailSent?.sent);
      const previousSendInfo = previouslySent
        ? {
            sentDate: invoice.emailSent.sentDate,
            sentTo: invoice.emailSent.sentTo || customerEmail
          }
        : null;

      let template;
      if (invoice.template && invoice.template._id) {
        template = await InvoiceTemplate.findById(invoice.template._id);
      }
      if (!template) {
        template = await InvoiceTemplate.findOne({ isDefault: true });
      }

      if (!template) {
        template = {
          companyInfo: {
            name: 'Glücksmomente Manufaktur',
            isSmallBusiness: true
          }
        };
      }

      const bestellungData = {
        bestellnummer: invoice.invoiceNumber,
        bestelldatum: invoice.dates?.invoiceDate ? new Date(invoice.dates.invoiceDate).toISOString() : new Date().toISOString(),
        faelligkeitsdatum: invoice.dates?.dueDate ? new Date(invoice.dates.dueDate).toISOString() : null,
        kundennummer: `K-${invoice._id.toString().slice(-6).toUpperCase()}`,
        besteller: {
          vorname: invoice.customer?.customerData?.firstName || '',
          nachname: invoice.customer?.customerData?.lastName || '',
          firma: invoice.customer?.customerData?.company || '',
          email: customerEmail,
          adresse: {
            strasse: invoice.customer?.customerData?.street || '',
            plz: invoice.customer?.customerData?.postalCode || '',
            stadt: invoice.customer?.customerData?.city || ''
          }
        },
        rechnungsadresse: {
          vorname: invoice.customer?.customerData?.firstName || '',
          nachname: invoice.customer?.customerData?.lastName || '',
          firma: invoice.customer?.customerData?.company || '',
          strasse: (invoice.customer?.customerData?.street || '').split(' ')[0] || '',
          hausnummer: (invoice.customer?.customerData?.street || '').split(' ').slice(1).join(' ') || '',
          plz: invoice.customer?.customerData?.postalCode || '',
          stadt: invoice.customer?.customerData?.city || '',
          land: invoice.customer?.customerData?.country || 'Deutschland'
        },
        artikel: (invoice.items || []).map(item => ({
          name: item.productData?.name || item.name || 'Produktname fehlt',
          beschreibung: item.productData?.description || item.description || '',
          sku: item.productData?.sku || '',
          menge: item.quantity,
          preis: item.unitPrice,
          einzelpreis: item.unitPrice,
          gesamtpreis: item.total
        })),
        gesamtsumme: invoice.amounts?.total || 0,
        versandkosten: invoice.amounts?.shippingCost || 0,
        zahlungsmethode: invoice.payment?.method || 'Überweisung',
        notes: {
          customer: invoice.notes?.customer || '',
          internal: invoice.notes?.internal || ''
        }
      };

      const isSmallBusiness = template.companyInfo?.isSmallBusiness || false;
      const productTotal = invoice.amounts?.subtotal || ((invoice.amounts?.total || 0) - (invoice.amounts?.shippingCost || 0));
      const shippingCost = invoice.amounts?.shippingCost || 0;

      if (isSmallBusiness) {
        bestellungData.nettosumme = productTotal;
        bestellungData.mwst = 0;
      } else {
        const totalIncludingShipping = productTotal + shippingCost;
        bestellungData.nettosumme = totalIncludingShipping / 1.19;
        bestellungData.mwst = totalIncludingShipping - bestellungData.nettosumme;
      }

      let pdfBuffer = null;
      try {
        pdfBuffer = await PDFService.generateInvoicePDF(bestellungData, template);
      } catch (pdfError) {
        console.warn('⚠️ PDF-Generierung fehlgeschlagen, E-Mail wird ohne PDF versendet:', pdfError.message);
      }

      const emailResult = await emailService.sendInvoiceEmail(customerEmail, invoice, pdfBuffer);
      if (!emailResult.success) {
        const rawEmailError = String(emailResult.error || 'E-Mail konnte nicht versendet werden');
        const lowerEmailError = rawEmailError.toLowerCase();

        const isRecipientRestrictionError =
          lowerEmailError.includes('you can only send testing emails') ||
          lowerEmailError.includes('verify a domain at resend.com/domains') ||
          lowerEmailError.includes('domain is not verified');

        const isEmailProviderConfigError =
          lowerEmailError.includes('e-mail-service deaktiviert') ||
          lowerEmailError.includes('kein e-mail-provider konfiguriert');

        const responseStatus = isRecipientRestrictionError
          ? 422
          : isEmailProviderConfigError
            ? 503
            : 503;

        return res.status(responseStatus).json({
          success: false,
          message: rawEmailError,
          code: isRecipientRestrictionError
            ? 'EMAIL_RECIPIENT_RESTRICTION'
            : isEmailProviderConfigError
              ? 'EMAIL_PROVIDER_NOT_CONFIGURED'
              : 'EMAIL_DELIVERY_FAILED'
        });
      }

      invoice.emailSent = {
        sent: true,
        sentDate: new Date(),
        sentTo: customerEmail
      };
      if (invoice.status === 'draft') {
        invoice.status = 'sent';
      }
      await invoice.save();

      res.json({
        success: true,
        message: previouslySent
          ? `Rechnung ${invoice.invoiceNumber} wurde erneut per E-Mail an ${customerEmail} gesendet`
          : `Rechnung ${invoice.invoiceNumber} wurde per E-Mail an ${customerEmail} gesendet`,
        alreadySent: previouslySent,
        data: {
          invoiceId: invoice._id,
          invoiceNumber: invoice.invoiceNumber,
          customerEmail,
          messageId: emailResult.messageId || null,
          previousSend: previousSendInfo
        }
      });
    } catch (error) {
      console.error('Fehler beim Versenden der Rechnungs-E-Mail:', error);
      res.status(500).json({
        success: false,
        message: 'Fehler beim Versenden der Rechnung per E-Mail',
        error: error.message
      });
    }
  }

  // PDF für Rechnung herunterladen
  async downloadInvoicePDF(req, res) {
    try {
      const { id } = req.params;
      
      const invoice = await Invoice.findById(id)
        .populate('customer.customerId', 'vorname nachname firma email telefon kundennummer adresse')
        .populate('template', 'name');
      
      if (!invoice) {
        return res.status(404).json({
          success: false,
          message: 'Rechnung nicht gefunden'
        });
      }

      // Daten für PDF-Service vorbereiten (PDFService erwartet bestellung-Format)
      const bestellungData = {
        bestellnummer: invoice.invoiceNumber,
        bestelldatum: invoice.dates?.invoiceDate ? new Date(invoice.dates.invoiceDate).toISOString() : new Date().toISOString(),
        faelligkeitsdatum: invoice.dates?.dueDate ? new Date(invoice.dates.dueDate).toISOString() : null,
        kundennummer: `K-${invoice._id.toString().slice(-6).toUpperCase()}`,
        besteller: {
          vorname: invoice.customer.customerData?.firstName || '',
          nachname: invoice.customer.customerData?.lastName || '',
          firma: invoice.customer.customerData?.company || '',
          email: invoice.customer.customerData?.email || '',
          adresse: {
            strasse: invoice.customer.customerData?.street || '',
            plz: invoice.customer.customerData?.postalCode || '',
            stadt: invoice.customer.customerData?.city || ''
          }
        },
        rechnungsadresse: {
          vorname: invoice.customer.customerData?.firstName || '',
          nachname: invoice.customer.customerData?.lastName || '',
          firma: invoice.customer.customerData?.company || '',
          strasse: (invoice.customer.customerData?.street || '').split(' ')[0] || '',
          hausnummer: (invoice.customer.customerData?.street || '').split(' ').slice(1).join(' ') || '',
          plz: invoice.customer.customerData?.postalCode || '',
          stadt: invoice.customer.customerData?.city || '',
          land: invoice.customer.customerData?.country || 'Deutschland'
        },
        artikel: invoice.items.map(item => ({
          name: item.productData?.name || item.name || 'Produktname fehlt',
          beschreibung: item.productData?.description || item.description || '',
          sku: item.productData?.sku || '',
          menge: item.quantity,
          preis: item.unitPrice,
          einzelpreis: item.unitPrice,
          gesamtpreis: item.total
        })),
        gesamtsumme: invoice.amounts.total,
        versandkosten: invoice.amounts.shippingCost || 0, // ✅ Versandkosten hinzufügen
        zahlungsmethode: invoice.payment.method || 'Überweisung',
        notes: {
          customer: invoice.notes?.customer || '',
          internal: invoice.notes?.internal || ''
        }
      };

      // AKTUELLES Template aus Datenbank laden für konsistente Einstellungen
      let template;
      if (invoice.template && invoice.template._id) {
        template = await InvoiceTemplate.findById(invoice.template._id);
      }
      if (!template) {
        template = await InvoiceTemplate.findOne({ isDefault: true });
      }
      
      if (!template) {
        console.warn('⚠️ Kein Template gefunden, verwende Minimal-Fallback');
        template = {
          companyInfo: {
            name: 'Glücksmomente Manufaktur',
            isSmallBusiness: true
          }
        };
      }
      
      // MwSt-Berechnung basierend auf Template
      const isSmallBusiness = template.companyInfo?.isSmallBusiness || false;
      const productTotal = invoice.amounts.subtotal || (invoice.amounts.total - (invoice.amounts.shippingCost || 0));
      const shippingCost = invoice.amounts.shippingCost || 0;
      
      if (isSmallBusiness) {
        bestellungData.nettosumme = productTotal;
        bestellungData.mwst = 0;
      } else {
        // Bei USt-pflichtigen Unternehmen: Netto = Brutto / 1.19, MwSt = Brutto - Netto
        // Aber Versandkosten separat behandeln (meist auch USt-pflichtig)
        const totalIncludingShipping = productTotal + shippingCost;
        bestellungData.nettosumme = totalIncludingShipping / 1.19;
        bestellungData.mwst = totalIncludingShipping - bestellungData.nettosumme;
      }
      
      console.log('🎨 PDF-Template:', template.name || 'Unnamed');
      console.log('💰 USt-Behandlung:', template.companyInfo?.isSmallBusiness ? 'Kleinunternehmer' : 'USt-pflichtig');
      console.log('💰 MwSt-Berechnung:');
      console.log('  - Kleinunternehmer:', isSmallBusiness);
      console.log('  - Gesamtsumme:', bestellungData.gesamtsumme.toFixed(2), '€');
      console.log('  - Versandkosten:', bestellungData.versandkosten.toFixed(2), '€');
      console.log('  - Nettosumme:', bestellungData.nettosumme.toFixed(2), '€');
      console.log('  - MwSt-Betrag:', bestellungData.mwst.toFixed(2), '€');
      console.log('🧾 Bestellung-Daten für PDF:');
      console.log('  - Kundennummer:', bestellungData.kundennummer);
      console.log('  - Artikel-Count:', bestellungData.artikel.length);
      console.log('  - Artikel-Namen:', bestellungData.artikel.map(a => a.name).join(', '));
      console.log('  - Kunde:', bestellungData.besteller.vorname, bestellungData.besteller.nachname);
      console.log('  - Rechnungsadresse:', bestellungData.rechnungsadresse.vorname, bestellungData.rechnungsadresse.nachname, bestellungData.rechnungsadresse.stadt);
      console.log('  - Customer populated:', !!invoice.customer.customerData);
      console.log('  - Customer Adresse:', invoice.customer.customerData?.street);
      console.log('  - Customer PLZ:', invoice.customer.customerData?.postalCode);
      console.log('📝 Notizen:', {
        customer: invoice.notes?.customer,
        internal: invoice.notes?.internal
      });
      
      // PDF mit AKTUELLEM Template generieren
      console.log('🧾 Generiere PDF für Invoice:', invoice.invoiceNumber);
      const pdfBuffer = await PDFService.generateInvoicePDF(bestellungData, template);
      console.log('✅ PDF Buffer Größe:', pdfBuffer.length, 'bytes');
      
      // Check if it's a preview request
      const isPreview = req.query.preview === 'true';
      
      // PDF Headers setzen
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Length', pdfBuffer.length);
      if (isPreview) {
        // Für Vorschau: PDF im Browser anzeigen
        res.setHeader('Content-Disposition', `inline; filename="Rechnung_${invoice.invoiceNumber}.pdf"`);
      } else {
        // Für Download: PDF herunterladen
        res.setHeader('Content-Disposition', `attachment; filename="Rechnung_${invoice.invoiceNumber}.pdf"`);
      }
      
      // PDF als Buffer senden (nicht als JSON)
      res.end(pdfBuffer);
      
    } catch (error) {
      console.error('Fehler beim PDF-Download:', error);
      res.status(500).json({
        success: false,
        message: 'Fehler beim Erstellen der PDF',
        error: error.message
      });
    }
  }

  // Vorschau der Rechnung (HTML-Preview vor Erstellung)
  async previewInvoice(req, res) {
    try {
      const {
        customerData,
        items,
        shippingCost = 0,
        includeVat,
        notes,
        templateId
      } = req.body;

      // Validierung
      if (!items || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Mindestens ein Artikel ist erforderlich'
        });
      }

      // Artikel verarbeiten
      const processedItems = [];
      for (const item of items) {
        let productData = {
          name: item.name || 'Unbekanntes Produkt',
          description: item.description || '',
          sku: item.sku || '',
          category: item.category || ''
        };

        // Falls Produkt-ID vorhanden, Daten aus DB laden
        if (item.productId) {
          const Product = require('../models/Product');
          const product = await Product.findById(item.productId);
          if (product) {
            productData = {
              name: product.name,
              description: product.beschreibung,
              sku: product.sku || product._id.toString(),
              category: product.kategorie
            };
          }
        }

        processedItems.push({
          productId: item.productId || null,
          serviceLeistungId: item.serviceLeistungId || null,
          productData,
          quantity: item.quantity,
          unitPrice: parseFloat(item.unitPrice),
          total: item.quantity * parseFloat(item.unitPrice)
        });
      }

      // Template laden für Steuer-Einstellungen
      let template = null;
      let isSmallBusiness = false;
      
      if (templateId) {
        template = await InvoiceTemplate.findById(templateId);
        if (template) {
          isSmallBusiness = template.companyInfo?.isSmallBusiness || false;
        }
      }

      // Beträge berechnen
      const subtotal = processedItems.reduce((sum, item) => sum + item.total, 0);
      const shippingCostNum = parseFloat(shippingCost) || 0;
      const shouldApplyVat = !isSmallBusiness && Boolean(includeVat);
      const vatAmount = shouldApplyVat ? (subtotal + shippingCostNum) * 0.19 : 0;
      const total = subtotal + shippingCostNum + vatAmount;
      
      // Fälligkeitsdatum berechnen (30 Tage nach heute)
      const invoiceDate = new Date();
      const dueDate = new Date(invoiceDate);
      dueDate.setDate(dueDate.getDate() + 30);

      // HTML generieren mit buildProductsTable
      const InvoiceController = require('./invoiceController');
      const invoiceController = new InvoiceController();

      // Produkttabelle-HTML generieren
      const productsTableHtml = invoiceController.buildProductsTable(
        processedItems.map(item => ({
          name: item.productData.name,
          sku: item.productData.sku,
          description: item.productData.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          total: item.total
        })),
        1,
        true
      );

      // Zusammenfassung HTML
      const summaryHtml = `
        <div style="margin-top: 20px; padding: 15px; background-color: #f5f5f5; border-radius: 5px;">
          <table style="width: 100%; border-collapse: collapse;">
            <tbody>
              <tr>
                <td style="text-align: right; padding: 5px 10px;"><strong>Zwischensumme:</strong></td>
                <td style="text-align: right; padding: 5px 10px;">${subtotal.toFixed(2)}€</td>
              </tr>
              ${shippingCostNum > 0 ? `
              <tr>
                <td style="text-align: right; padding: 5px 10px;"><strong>Versandkosten:</strong></td>
                <td style="text-align: right; padding: 5px 10px;">${shippingCostNum.toFixed(2)}€</td>
              </tr>
              ` : ''}
              ${!isSmallBusiness ? `
              <tr>
                <td style="text-align: right; padding: 5px 10px;"><strong>MwSt. (19%):</strong></td>
                <td style="text-align: right; padding: 5px 10px;">${vatAmount.toFixed(2)}€</td>
              </tr>
              ` : ''}
              <tr style="border-top: 2px solid #333;">
                <td style="text-align: right; padding: 5px 10px;"><strong>GESAMTSUMME:</strong></td>
                <td style="text-align: right; padding: 5px 10px;"><strong>${total.toFixed(2)}€</strong></td>
              </tr>
            </tbody>
          </table>
        </div>
      `;

      // Kunden-Informationen HTML
      const customerHtml = `
        <div style="margin-bottom: 20px;">
          <h3>Rechnungsempfänger:</h3>
          <p>
            ${customerData.salutation || 'Herr'} ${customerData.firstName || ''} ${customerData.lastName || ''}<br>
            ${customerData.company ? customerData.company + '<br>' : ''}
            ${customerData.street || ''}<br>
            ${customerData.postalCode || ''} ${customerData.city || ''}<br>
            ${customerData.country || 'Deutschland'}
          </p>
        </div>
      `;

      // Komplette Vorschau HTML
      const previewHtml = `
        <!DOCTYPE html>
        <html lang="de">
        <head>
          <meta charset="UTF-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Rechnungsvorschau</title>
          <style>
            body { font-family: Arial, sans-serif; margin: 20px; background-color: #f0f0f0; }
            .preview-container { background-color: white; padding: 30px; border-radius: 5px; box-shadow: 0 2px 5px rgba(0,0,0,0.1); }
            table { width: 100%; border-collapse: collapse; }
            th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
            th { background-color: #f5f5f5; font-weight: bold; }
            tr:nth-child(even) { background-color: #f9f9f9; }
            .text-center { text-align: center; }
            .text-right { text-align: right; }
            .product-name { font-weight: bold; }
            .product-sku { font-size: 0.9em; color: #666; }
            .product-description { color: #555; font-style: italic; }
            h2 { color: #333; border-bottom: 2px solid #0066cc; padding-bottom: 10px; }
            h3 { color: #666; margin-top: 20px; }
            .preview-header { background-color: #e8f0ff; padding: 15px; border-radius: 5px; margin-bottom: 20px; }
            .preview-note { background-color: #fff3cd; padding: 10px; border-left: 4px solid #ffc107; margin-top: 20px; }
          </style>
        </head>
        <body>
          <div class="preview-container">
            <div class="preview-header">
              <h2>📋 RECHNUNGSVORSCHAU</h2>
              <p><strong>Rechnungsdatum:</strong> ${invoiceDate.toLocaleDateString('de-DE')}</p>
              <p><strong>Fälligkeitsdatum:</strong> ${dueDate.toLocaleDateString('de-DE')}</p>
            </div>
            
            ${customerHtml}
            
            <h2 style="margin-top: 30px;">Artikel</h2>
            ${productsTableHtml}
            
            <h2 style="margin-top: 30px;">Summen</h2>
            ${summaryHtml}
            
            <div class="preview-note">
              <strong>💡 Hinweis:</strong> Dies ist eine Vorschau. Die tatsächliche Rechnung enthält möglicherweise zusätzliche Informationen (Firmendaten, Zahlungsbedingungen, etc.).
            </div>
          </div>
        </body>
        </html>
      `;

      res.json({
        success: true,
        data: {
          html: previewHtml,
          preview: true
        }
      });

    } catch (error) {
      console.error('Fehler bei der Rechnungsvorschau:', error);
      res.status(500).json({
        success: false,
        message: 'Fehler bei der Rechnungsvorschau',
        error: error.message
      });
    }
  }
}

module.exports = new InvoiceService();