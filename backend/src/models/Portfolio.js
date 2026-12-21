const mongoose = require('mongoose');

// Kategorien ohne Seifen-Rezeptur: Seife, Aroma, Seifenform und Verpackung sind dort nicht erforderlich
const NON_SOAP_CATEGORIES = ['werkstuck', 'schmuck', 'druck3d', 'deko', 'bilder', 'plotter'];

const portfolioSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    unique: true, // Dies erstellt automatisch einen Index - entferne duplicaten schema.index()
    trim: true
  },
  article_number: {
    type: String,
    trim: true,
    uppercase: true
  },
  seife: {
    type: String,
    validate: {
      validator: function(v) {
        // Werkstücke und Schmuck benötigen keine Seife
        if (NON_SOAP_CATEGORIES.includes(this.kategorie)) return true;
        return this.kategorie === 'seife' ? !!v && v.trim().length > 0 : true;
      },
      message: 'Seife ist für Seifen-Kategorie erforderlich'
    },
    trim: true,
    default: ''
  },
  gramm: {
    type: Number,
    // Bei Deko-Unikaten, Bildern und Plotterarbeiten ist das Gewicht optional
    required: function() { return !['deko', 'bilder', 'plotter'].includes(this.kategorie); },
    min: 1
  },
  // Erweiterte Konfiguration für Produkte mit zwei Rohseifen
  rohseifenKonfiguration: {
    verwendeZweiRohseifen: {
      type: Boolean,
      default: false
    },
    seife2: {
      type: String,
      default: '',
      trim: true
    },
    gewichtVerteilung: {
      seife1Prozent: {
        type: Number,
        default: 100,
        min: 0,
        max: 100
      },
      seife2Prozent: {
        type: Number,
        default: 0,
        min: 0,
        max: 100
      }
    }
  },
  aroma: {
    type: String,
    validate: {
      validator: function(v) {
        if (NON_SOAP_CATEGORIES.includes(this.kategorie)) return true;
        return this.kategorie === 'seife' ? !!v && v.trim().length > 0 : true;
      },
      message: 'Aroma ist für Seifen-Kategorie erforderlich'
    },
    trim: true,
    default: ''
  },
  // Produktkategorie für Filterung
  kategorie: {
    type: String,
    required: true,
    enum: ['seife', 'werkstuck', 'schmuck', 'druck3d', 'deko', 'bilder', 'plotter'],
    default: 'seife'
    // Index wird unten per portfolioSchema.index() definiert
  },
  seifenform: {
    type: String,
    validate: {
      validator: function(v) {
        if (NON_SOAP_CATEGORIES.includes(this.kategorie)) return true;
        return this.kategorie === 'seife' ? !!v && v.trim().length > 0 : true;
      },
      message: 'Seifenform ist für Seifen-Kategorie erforderlich'
    },
    trim: true,
    default: ''
  },
  zusatz: {
    type: String,
    default: '',
    trim: true
  },
  optional: {
    type: String,
    default: '',
    trim: true
  },
  
  // Zusatzinhaltsstoffe-Konfiguration (NEU)
  zusatzinhaltsstoffe: [{
    inhaltsstoffName: {
      type: String,
      required: true,
      trim: true
    },
    menge: {
      type: Number,
      required: true,
      min: 0,
      max: 50 // Maximal 50g pro Zusatz bei 100g Seife
    },
    einheit: {
      type: String,
      enum: ['gramm', 'prozent'],
      default: 'gramm'
    },
    hinweise: {
      type: String,
      default: '',
      trim: true
    }
  }],
  
  verpackung: {
    type: String,
    validate: {
      validator: function(v) {
        if (NON_SOAP_CATEGORIES.includes(this.kategorie)) return true;
        return this.kategorie === 'seife' ? !!v && v.trim().length > 0 : true;
      },
      message: 'Verpackung ist für Seifen-Kategorie erforderlich'
    },
    trim: true,
    default: ''
  },
  
  // Werkstück-spezifische Felder (optional für Fallback-Berechnungen)
  giessform: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Giessform',
    required: false  // Optional - ermöglicht Fallback-Berechnungen
  },
  giesswerkstoff: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Giesswerkstoff',
    required: false  // Optional - ermöglicht Fallback-Berechnungen
  },
  
  // Gießwerkstoff-Konfiguration für Berechnungen
  giesswerkstoffKonfiguration: {
    berechnungsFaktor: {
      type: Number,
      default: 1.5,
      min: 1.0,
      max: 10.0
    },
    schwundProzent: {
      type: Number,
      default: 5,
      min: 0,
      max: 50
    }
  },
  
  // Gießzusatzstoffe-Konfiguration für Werkstücke
  giesszusatzstoffe: [{
    zusatzstoffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Giesszusatzstoff',
      required: true
    },
    mischverhaeltnis: {
      type: Number,
      required: true,
      min: 0,
      max: 100, // Prozent vom Gießwerkstoff
      default: 1
    },
    einheit: {
      type: String,
      enum: ['prozent', 'gramm', 'ml', 'kubikmeter'],
      default: 'prozent'
    },
    hinweise: {
      type: String,
      default: '',
      trim: true
    }
  }],
  
  // Abmessungen (für beide Kategorien nutzbar)
  abmessungen: {
    laenge: {
      type: Number,
      default: 0,
      min: 0
    },
    breite: {
      type: Number,
      default: 0,
      min: 0
    },
    hoehe: {
      type: Number,
      default: 0,
      min: 0
    },
    durchmesser: {
      type: Number,
      default: 0,
      min: 0
    },
    einheit: {
      type: String,
      default: 'cm',
      enum: ['mm', 'cm', 'm']
    }
  },
  
  // Preis
  preis: {
    type: Number,
    default: 0,
    min: 0
  },
  // Reversible sale flag with percentage discount applied on top of base price.
  sale: {
    isOnSale: {
      type: Boolean,
      default: false
    },
    discountPercent: {
      type: Number,
      default: 0,
      min: 0,
      max: 100
    },
    startsAt: {
      type: Date,
      default: null
    },
    endsAt: {
      type: Date,
      default: null
    }
  },
  // Produktbeschreibung & Details
  beschreibung: {
    kurz: {
      type: String,
      default: '',
      trim: true,
      maxlength: 200
    },
    lang: {
      type: String,
      default: '',
      trim: true
    },
    inhaltsstoffe: {
      type: String,
      default: '',
      trim: true
    },
    anwendung: {
      type: String,
      default: '',
      trim: true
    },
    besonderheiten: {
      type: String,
      default: '',
      trim: true
    }
  },
  // Externer Weblink (z.B. Drive-Dokument)
  weblink: {
    type: String,
    default: '',
    trim: true,
    validate: {
      validator: function(v) {
        if (!v) return true; // Leerer String ist OK
        // Einfache URL-Validierung
        return /^https?:\/\/.+/.test(v);
      },
      message: 'Weblink muss eine gültige URL sein (http:// oder https://)'
    }
  },
  // Produktbilder (Base64 für Cloud-Deployment)
  bilder: {
    hauptbild: {
      type: String,
      default: '',
      trim: true
    },
    hauptbildData: {
      data: {
        type: String, // Base64-encoded image
        default: ''
      },
      contentType: {
        type: String, // MIME type (image/jpeg, image/png, etc.)
        default: ''
      }
    },
    galerie: [{
      url: {
        type: String,
        trim: true
      },
      data: {
        type: String, // Base64-encoded image
        default: ''
      },
      contentType: {
        type: String, // MIME type
        default: ''
      },
      alt_text: {
        type: String,
        default: '',
        trim: true
      }
    }],
    alt_text: {
      type: String,
      default: '',
      trim: true
    }
  },
  // ── Schmuck-spezifische Details ─────────────────────────────────────────────
  schmuckDetails: {
    schmuckTyp: {
      type: String,
      enum: ['ring', 'kette', 'armband', 'ohrring', 'anhaenger', 'brosche', 'sonstiges', ''],
      default: ''
    },
    material: {
      type: String,
      default: '',
      trim: true
    },
    oberflaeche: {
      type: String,
      default: '',
      trim: true
    },
    ringgroesse: {
      type: String,
      default: '',
      trim: true
    },
    kettenlaenge: {
      type: Number,
      default: 0,
      min: 0
    },
    nickelhaltig: {
      type: Boolean,
      default: false
    },
    steinbesatz: {
      type: String,
      default: '',
      trim: true
    }
  },

  // ── 3D-Druck-spezifische Details ────────────────────────────────────────────
  // Gewicht (gramm), Abmessungen und Verkaufspreis (preis) nutzen die gemeinsamen Felder.
  druckDetails: {
    material: {
      type: String,
      default: '',
      trim: true,
      maxlength: 100
    },
    farbe: {
      type: String,
      default: '',
      trim: true,
      maxlength: 100
    },
    schichthoehe: {
      type: Number,
      default: 0,
      min: 0
    },
    nachbearbeitung: {
      type: String,
      default: '',
      trim: true,
      maxlength: 200
    },
    temperaturbestaendigkeit: {
      type: Number,
      default: 0,
      min: 0
    },
    // Hinweis "Nicht für Kinder geeignet" (steuert im Admin Zielgruppe und Warnhinweise)
    nichtFuerKinder: {
      type: Boolean,
      default: true
    }
  },

  // ── Deko-Unikate (z. B. aus Holz, optional mit batteriebetriebener Lichterkette) ──
  // Gewicht, Abmessungen und der feste Verkaufspreis (preis) nutzen die gemeinsamen Felder.
  dekoDetails: {
    material: {
      type: String,
      default: '',
      trim: true,
      maxlength: 100
    },
    farbe: {
      type: String,
      default: '',
      trim: true,
      maxlength: 100
    },
    mitBeleuchtung: {
      type: Boolean,
      default: false
    },
    // z. B. "LED-Lichterkette, 20 LEDs, warmweiß"
    beleuchtung: {
      type: String,
      default: '',
      trim: true,
      maxlength: 200
    },
    // z. B. "2 × AA (Mignon)" oder "CR2032 Knopfzelle"
    batterietyp: {
      type: String,
      default: '',
      trim: true,
      maxlength: 100
    },
    batterienEnthalten: {
      type: Boolean,
      default: false
    }
  },

  // ── Bilder (Originale oder Drucke) ── Maße, Gewicht und der feste Verkaufspreis nutzen die gemeinsamen Felder.
  bildDetails: {
    bildart: { type: String, enum: ['original', 'druck', ''], default: 'original' },
    // z. B. "Acrylmalerei", "Aquarell", "Fine-Art-Druck"
    technik: { type: String, default: '', trim: true, maxlength: 100 },
    // Malgrund bzw. Trägermaterial, z. B. "Leinwand auf Keilrahmen", "Aquarellpapier 300 g/m²"
    untergrund: { type: String, default: '', trim: true, maxlength: 100 },
    motiv: { type: String, default: '', trim: true, maxlength: 150 },
    // Nur bei Drucken, z. B. "limitiert, 1/20" oder "offene Auflage"
    auflage: { type: String, default: '', trim: true, maxlength: 60 },
    entstehungsjahr: { type: Number, default: null, min: 1900, max: 2100 },
    signiert: { type: Boolean, default: false },
    gerahmt: { type: Boolean, default: false },
    rahmen: { type: String, default: '', trim: true, maxlength: 150 },
    mitGlas: { type: Boolean, default: false },
    // z. B. "Zackenaufhänger", "Aufhängeschnur", "zum Hinstellen"
    aufhaengung: { type: String, default: '', trim: true, maxlength: 100 },
    // Interne Bestätigung: Urheber-/Nutzungsrechte am Motiv liegen vor (Voraussetzung zum Aktivschalten)
    rechteBestaetigt: { type: Boolean, default: false }
  },

  // ── GPSR – Produktsicherheitspflichtangaben (EU) 2023/988 ────────────────────
  gpsr: {
    verwendungszweck: {
      type: String,
      default: '',
      trim: true
    },
    warnhinweise: {
      type: String,
      default: '',
      trim: true
    },
    zielgruppe: {
      type: String,
      default: '',
      trim: true
    },
    // Hersteller / Inverkehrbringer (falls abweichend von Firmendaten)
    herstellerAbweichend: {
      type: Boolean,
      default: false
    },
    herstellerName: {
      type: String,
      default: '',
      trim: true
    },
    herstellerAnschrift: {
      type: String,
      default: '',
      trim: true
    },
    herstellerEmail: {
      type: String,
      default: '',
      trim: true
    }
  },

  // Zusätzliche Metadaten
  aktiv: {
    type: Boolean,
    default: false // ✅ Neue Produkte standardmäßig inaktiv
  },
  reihenfolge: {
    type: Number,
    default: 0
  }
}, {
  collection: 'portfolio',
  timestamps: true // Erstellt automatisch createdAt und updatedAt
});

// ⚡ PERFORMANCE-OPTIMIERTE INDICES für MongoDB Sort Operations
// Verhindert "Sort exceeded memory limit" Fehler durch effiziente Indexnutzung

// 1. Public Route: GET /api/portfolio/with-prices
//    Query: .find({ aktiv: true }).sort({ reihenfolge: 1, name: 1 })
portfolioSchema.index({ aktiv: 1, reihenfolge: 1, name: 1 });

// 2. Admin Route: GET /api/admin/portfolio
//    Query: .find({}).sort({ reihenfolge: 1, createdAt: -1 })
portfolioSchema.index({ reihenfolge: 1, createdAt: -1 });

// 3. Einzelne Indices für Lookups und Filterung
portfolioSchema.index({ seife: 1 });
portfolioSchema.index({ aroma: 1 });
portfolioSchema.index({ kategorie: 1 });  // Bereits als inline index definiert, hier zur Dokumentation
portfolioSchema.index({ article_number: 1 }, { unique: true, sparse: true });

// Pre-save Hook für Datenvalidierung
portfolioSchema.pre('save', function(next) {
  // Validierung für Zwei-Rohseifen-Konfiguration
  if (this.rohseifenKonfiguration.verwendeZweiRohseifen) {
    // Prüfe dass zweite Seife angegeben ist
    if (!this.rohseifenKonfiguration.seife2 || this.rohseifenKonfiguration.seife2.trim() === '') {
      return next(new Error('Bei Verwendung von zwei Rohseifen muss die zweite Seife angegeben werden'));
    }
    
    // Prüfe dass Gewichtsverteilung korrekt ist
    const seife1Prozent = this.rohseifenKonfiguration.gewichtVerteilung.seife1Prozent;
    const seife2Prozent = this.rohseifenKonfiguration.gewichtVerteilung.seife2Prozent;
    
    if (Math.abs(seife1Prozent + seife2Prozent - 100) > 0.01) {
      return next(new Error('Gewichtsverteilung muss genau 100% ergeben'));
    }
    
    // Setze seife2Prozent automatisch wenn nicht gesetzt
    if (seife2Prozent === 0 && seife1Prozent !== 100) {
      this.rohseifenKonfiguration.gewichtVerteilung.seife2Prozent = 100 - seife1Prozent;
    }
  } else {
    // Bei einer Rohseife: Setze Defaults zurück
    this.rohseifenKonfiguration.seife2 = '';
    this.rohseifenKonfiguration.gewichtVerteilung.seife1Prozent = 100;
    this.rohseifenKonfiguration.gewichtVerteilung.seife2Prozent = 0;
  }
  
  next();
});

// Bilder dürfen erst für Kunden sichtbar (aktiv) sein, wenn die Rechte am Motiv bestätigt sind
portfolioSchema.pre('validate', function(next) {
  if (this.kategorie === 'bilder' && this.aktiv === true && this.bildDetails?.rechteBestaetigt !== true) {
    this.invalidate('bildDetails.rechteBestaetigt',
      'Bitte bestätigen, dass die Urheber- und Nutzungsrechte am Motiv vorliegen, bevor das Bild aktiv geschaltet wird');
  }
  next();
});

module.exports = mongoose.model('Portfolio', portfolioSchema);