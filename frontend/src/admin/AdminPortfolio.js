import React, { useState, useEffect, useRef } from 'react';
import {
  Paper,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Grid,
  Typography,
  IconButton,
  Chip,
  Box,
  Alert,
  Drawer,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  ListItemIcon,
  Divider,
  useMediaQuery,
  useTheme,
  FormControlLabel,
  Switch,
  Checkbox,
  FormHelperText,
  Card,
  CardContent,
  CardMedia,
  CardActions,
  ToggleButton,
  ToggleButtonGroup,
  Skeleton,
  Container,
  InputAdornment,
  Tooltip
} from '@mui/material';
import {
  Edit as EditIcon,
  Delete as DeleteIcon,
  Add as AddIcon,
  LocalShipping,
  ShoppingCart,
  Category,
  CameraAlt as CameraIcon,
  FilterList as FilterIcon,
  FileDownload as FileDownloadIcon,
  Download as DownloadIcon,
  Search as SearchIcon,
  Clear as ClearIcon
} from '@mui/icons-material';
import portfolioAdminService from '../services/portfolioAdminService';
import { getImageUrl, getPlaceholderImage } from '../utils/imageUtils';
import { shrinkImageForUpload } from '../utils/imageResize';
import { downloadProduktbild } from '../utils/imageDownload';
import { invalidateProductsCache } from '../utils/cacheUtils';

// Namenssuche: ohne Groß-/Kleinschreibung und Akzente/Umlaute ("gluckslicht" findet "Glückslicht").
const normalizeSearchText = (value) => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/ß/g, 'ss')
  .toLowerCase()
  .trim();

export const matchesProductName = (name, searchTerm) => {
  const term = normalizeSearchText(searchTerm);
  return !term || normalizeSearchText(name).includes(term);
};

// Status-, Sale- und Namensfilter (ohne Kategorie) – gilt für die Produktliste und die Zähler je Kategorie.
export const matchesPortfolioFilter = (item, { statusFilter = 'alle', saleFilter = 'alle', searchTerm = '' } = {}) => {
  if (statusFilter === 'aktiv' && item.aktiv !== true) return false;
  if (statusFilter === 'inaktiv' && item.aktiv === true) return false;
  if (saleFilter === 'sale' && !item.sale?.isOnSale) return false;
  return matchesProductName(item.name, searchTerm);
};

// Gründe, warum ein aktives Produkt nicht in den WhatsApp-/Meta-Katalog übertragen wird (gleiche Regeln wie der Feed).
export const metaCatalogIssues = (item) => {
  if (!item || item.aktiv !== true) return [];
  const issues = [];
  if (item.hatHauptbild === false) issues.push('kein Hauptbild');
  if (!(Number(item.preis) > 0) && item.kategorie !== 'plotter') issues.push('kein Preis');
  return issues;
};

// Öffentlicher Feed-Link: in Produktion die Backend-URL aus REACT_APP_API_URL, lokal relativ zur aktuellen Seite.
export const metaFeedUrl = (apiBase = process.env.REACT_APP_API_URL || '/api', origin = window.location.origin) => {
  const base = /^https?:\/\//.test(apiBase) ? apiBase : `${origin}${apiBase.startsWith('/') ? '' : '/'}${apiBase}`;
  return `${base.replace(/\/+$/, '')}/feeds/meta-katalog.csv`;
};

const SUMUP_KATEGORIEN_KEY = 'sumupExportKategorien';
const SUMUP_KATEGORIEN = [
  { id: 'werkstuck', label: 'Werkstücke' },
  { id: 'druck3d', label: '3D-Druck' },
  { id: 'deko', label: 'Deko-Unikate' },
  { id: 'bilder', label: 'Bilder' },
  { id: 'plotter', label: 'Plotterarbeiten' },
  { id: 'schmuck', label: 'Schmuck' },
  { id: 'seife', label: 'Seifen' }
];
import {
  DRUCK3D,
  DEKO,
  BILDER,
  PLOTTER,
  LEBENSMITTEL_HINWEIS,
  FIXED_PRICE_CATEGORIES,
  OPTIONAL_WEIGHT_CATEGORIES,
  PRODUCT_CATEGORY_LABELS,
  BILD_RECHTE_TEXT,
  BILD_ZIELGRUPPE,
  emptyBildDetails,
  bildDetailsToForm,
  bildDetailsSummary,
  formatBildMasse,
  bildGpsrDefaults,
  applyBildRahmen,
  emptyDekoDetails,
  dekoDetailsToForm,
  dekoDetailsSummary,
  dekoGpsrDefaults,
  applyDekoBeleuchtung,
  DRUCK_MATERIALS,
  DRUCK_MATERIAL_PROFILES,
  emptyDruckDetails,
  druckDetailsToForm,
  druckDetailsSummary,
  druckGpsrDefaults,
  applyDruckMaterial,
  applyNichtFuerKinder
} from '../utils/productCategories';

// Portfolio Admin Component
const AdminPortfolio = () => {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  
  // State für Portfolio Items
  const [portfolioItems, setPortfolioItems] = useState([]);
  const [filteredItems, setFilteredItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Navigation State
  const [selectedCategory, setSelectedCategory] = useState('alle');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState('alle'); // 'alle', 'aktiv', 'inaktiv'
  const [saleFilter, setSaleFilter] = useState('alle'); // 'alle', 'sale'
  const [searchTerm, setSearchTerm] = useState('');

  // Options für Dropdowns
  const [seifenOptions, setSeifenOptions] = useState([]);
  const [aromaOptions, setAromaOptions] = useState([]);
  const [seifenformOptions, setSeifenformOptions] = useState([]);
  const [verpackungOptions, setVerpackungOptions] = useState([]);
  const [giessformOptions, setGiessformOptions] = useState([]);
  const [giesswerkstoffOptions, setGiesswerkstoffOptions] = useState([]);

  // State fuer das Anlegen neuer Duftoele und Rohseifen
  const [showCreateAroma, setShowCreateAroma] = useState(false);
  const [newAromaName, setNewAromaName] = useState('');
  const [newAromaDescription, setNewAromaDescription] = useState('');
  const [showCreateSeife, setShowCreateSeife] = useState(false);
  const [newSeifeName, setNewSeifeName] = useState('');
  const [newSeifeDescription, setNewSeifeDescription] = useState('');

  // State für required documents reminder
  const [requiredDocumentsDialog, setRequiredDocumentsDialog] = useState({ open: false, category: null, docTypes: [] });

  // State für Gießformen PDF Export
  const [giessformenExportDialog, setGiessformenExportDialog] = useState(false);
  const [availableGiessformen, setAvailableGiessformen] = useState([]);
  const [selectedGiessformIds, setSelectedGiessformIds] = useState([]);
  const [loadingGiessformen, setLoadingGiessformen] = useState(false);

  // SumUp hat keine Artikel-Schnittstelle: Der Export merkt sich den exportierten Stand, damit nur Änderungen importiert werden müssen.
  const [sumupStatus, setSumupStatus] = useState(null);
  const sumupApiBase = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';
  // Gewählte Kategorien für den SumUp-Export (gemerkt im Browser; Seifen standardmäßig nicht, da nicht mehr im Verkauf)
  const [sumupKategorien, setSumupKategorien] = useState(() => {
    try {
      const gespeichert = JSON.parse(localStorage.getItem(SUMUP_KATEGORIEN_KEY));
      if (Array.isArray(gespeichert) && gespeichert.length) {
        // Kategorien, die es beim Speichern der Auswahl noch nicht gab, sind automatisch dabei
        const bekannt = JSON.parse(localStorage.getItem(`${SUMUP_KATEGORIEN_KEY}Bekannt`) || '["werkstuck","druck3d","deko","schmuck","seife"]');
        return [...gespeichert, ...SUMUP_KATEGORIEN.map((k) => k.id).filter((id) => !bekannt.includes(id) && !gespeichert.includes(id))];
      }
    } catch { /* Standard verwenden */ }
    return SUMUP_KATEGORIEN.filter((k) => k.id !== 'seife').map((k) => k.id);
  });
  const [sumupDialog, setSumupDialog] = useState({ open: false, nurAenderungen: true });
  const sumupAenderungenIn = (kategorien) => {
    if (!sumupStatus) return 0;
    if (!sumupStatus.proKategorie) return sumupStatus.neu.length + sumupStatus.geaendert.length;
    return kategorien.reduce((summe, k) => summe + (sumupStatus.proKategorie[k]?.neu || 0) + (sumupStatus.proKategorie[k]?.geaendert || 0), 0);
  };
  const sumupChangeCount = sumupAenderungenIn(sumupKategorien);
  const toggleSumupKategorie = (id) => setSumupKategorien((aktuell) => {
    const neu = aktuell.includes(id) ? aktuell.filter((k) => k !== id) : [...aktuell, id];
    localStorage.setItem(SUMUP_KATEGORIEN_KEY, JSON.stringify(neu));
    localStorage.setItem(`${SUMUP_KATEGORIEN_KEY}Bekannt`, JSON.stringify(SUMUP_KATEGORIEN.map((k) => k.id)));
    return neu;
  });
  const shortList = (names) => (names.length > 8 ? `${names.slice(0, 8).join(', ')} und ${names.length - 8} weitere` : names.join(', '));
  const loadSumupStatus = async () => {
    try {
      const response = await fetch(`${sumupApiBase}/admin/portfolio/export/sumup-status?all=1`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      if (!response.ok) return;
      const body = await response.json();
      if (body?.data) setSumupStatus(body.data);
    } catch (err) {
      console.error('SumUp-Status konnte nicht geladen werden:', err);
    }
  };
  const downloadSumupCsv = async (onlyChanges, kategorien = sumupKategorien) => {
    try {
      const teilauswahl = kategorien.length < SUMUP_KATEGORIEN.length ? `&kategorien=${kategorien.join(',')}` : '';
      const response = await fetch(`${sumupApiBase}/admin/portfolio/export/sumup-csv?all=1&images=0${onlyChanges ? '&nur=aenderungen' : ''}${teilauswahl}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      if (!response.ok) throw new Error('Export fehlgeschlagen');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `sumup_produkte_${onlyChanges ? 'aenderungen_' : ''}${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert('Fehler beim CSV-Export');
    } finally {
      loadSumupStatus();
    }
  };

  // Dialog mit dem Produkt-Feed-Link für den Meta Commerce Manager (WhatsApp Business)
  const [feedDialogOpen, setFeedDialogOpen] = useState(false);
  const [feedCopied, setFeedCopied] = useState(false);
  const feedUrl = metaFeedUrl();
  const copyFeedUrl = async () => {
    try {
      await navigator.clipboard.writeText(feedUrl);
      setFeedCopied(true);
    } catch (err) {
      console.error('Feed-Link konnte nicht kopiert werden:', err);
    }
  };

  const REQUIRED_DOCUMENTS = {
    seife: [
      { key: 'gpsr_konformitaetsblatt', label: 'GPSR – Produktsicherheits- & Konformitaetsblatt', required: true },
      { key: 'gpsr_risikoanalyse_art9', label: 'GPSR – Interne Risikoanalyse (Art. 9)', required: true },
      { key: 'reach_info_art33', label: 'REACH – Informationsdokument (Art. 33)', required: true },
      { key: 'lieferanten_dokumentencheck', label: 'Lieferanten-Dokumentencheck (REACH/GPSR)', required: true },
      { key: 'rueckverfolgbarkeitsregister', label: 'Rueckverfolgbarkeitsregister (Chargen / Komponenten)', required: true }
    ],
    werkstuck: [
      { key: 'gpsr_konformitaetsblatt', label: 'GPSR – Produktsicherheits- & Konformitaetsblatt', required: true },
      { key: 'gpsr_risikoanalyse_art9', label: 'GPSR – Interne Risikoanalyse (Art. 9)', required: true },
      { key: 'lieferanten_dokumentencheck', label: 'Lieferanten-Dokumentencheck (REACH/GPSR)', required: true },
      { key: 'rueckverfolgbarkeitsregister', label: 'Rueckverfolgbarkeitsregister (Chargen / Komponenten)', required: true }
    ],
    schmuck: [
      { key: 'gpsr_konformitaetsblatt', label: 'GPSR – Produktsicherheits- & Konformitaetsblatt', required: true },
      { key: 'gpsr_risikoanalyse_art9', label: 'GPSR – Interne Risikoanalyse (Art. 9)', required: true },
      { key: 'lieferanten_dokumentencheck', label: 'Lieferanten-Dokumentencheck (REACH/GPSR)', required: true },
      { key: 'rueckverfolgbarkeitsregister', label: 'Rueckverfolgbarkeitsregister (Chargen / Komponenten)', required: true },
      { key: 'webshop_compliance_schmuck', label: 'Webshop-Compliance-Checkliste (Schmuck)', required: false }
    ],
    druck3d: [
      { key: 'gpsr_konformitaetsblatt', label: 'GPSR – Produktsicherheits- & Konformitaetsblatt', required: true },
      { key: 'gpsr_risikoanalyse_art9', label: 'GPSR – Interne Risikoanalyse (Art. 9)', required: true },
      { key: 'lieferanten_dokumentencheck', label: 'Lieferanten-Dokumentencheck (REACH/GPSR)', required: true },
      { key: 'rueckverfolgbarkeitsregister', label: 'Rueckverfolgbarkeitsregister (Chargen / Komponenten)', required: true }
    ],
    deko: [
      { key: 'gpsr_konformitaetsblatt', label: 'GPSR – Produktsicherheits- & Konformitaetsblatt', required: true },
      { key: 'gpsr_risikoanalyse_art9', label: 'GPSR – Interne Risikoanalyse (Art. 9)', required: true },
      { key: 'lieferanten_dokumentencheck', label: 'Lieferanten-Dokumentencheck (REACH/GPSR)', required: true },
      { key: 'rueckverfolgbarkeitsregister', label: 'Rueckverfolgbarkeitsregister (Chargen / Komponenten)', required: true }
    ],
    bilder: [
      { key: 'gpsr_konformitaetsblatt', label: 'GPSR – Produktsicherheits- & Konformitaetsblatt', required: true },
      { key: 'gpsr_risikoanalyse_art9', label: 'GPSR – Interne Risikoanalyse (Art. 9)', required: true },
      { key: 'lieferanten_dokumentencheck', label: 'Lieferanten-Dokumentencheck (REACH/GPSR)', required: true },
      { key: 'rueckverfolgbarkeitsregister', label: 'Rueckverfolgbarkeitsregister (Chargen / Komponenten)', required: true }
    ],
    plotter: [
      { key: 'gpsr_konformitaetsblatt', label: 'GPSR – Produktsicherheits- & Konformitaetsblatt', required: true },
      { key: 'gpsr_risikoanalyse_art9', label: 'GPSR – Interne Risikoanalyse (Art. 9)', required: true },
      { key: 'lieferanten_dokumentencheck', label: 'Lieferanten-Dokumentencheck (REACH/GPSR)', required: true },
      { key: 'rueckverfolgbarkeitsregister', label: 'Rueckverfolgbarkeitsregister (Chargen / Komponenten)', required: true }
    ],
    kosmetik: [
      { key: 'pif_kosmetik', label: 'PIF – Nachweis der Produktinformationen (Kosmetik)', required: true },
      { key: 'cpsr_kosmetik', label: 'CPSR – Kosmetik-Sicherheitsbericht', required: true },
      { key: 'cpnp_kosmetik', label: 'CPNP-Anmeldung & Verwaltung', required: true },
      { key: 'gmp_kosmetik_check', label: 'GMP-Plausibilitaetspruefung', required: true },
      { key: 'kosmetik_etiketten_check', label: 'Kosmetik Etikett-Compliance Check', required: true },
      { key: 'lieferanten_dokumentencheck', label: 'Lieferanten-Dokumentencheck', required: true },
      { key: 'rueckverfolgbarkeitsregister', label: 'Rueckverfolgbarkeitsregister', required: true }
    ]
  };

  // Bild-Upload States
  const [uploadingImages, setUploadingImages] = useState({});
  const [downloading, setDownloading] = useState({});

  // Produktbild in Originalqualität herunterladen (z. B. wenn es auf dem Handy nicht mehr vorhanden ist)
  const handleImageDownload = async (item, art, index) => {
    const key = art === 'galerie' ? `${item._id}_galerie_${index}` : `${item._id}_hauptbild`;
    const pfad = art === 'galerie' ? `galerie/${index}` : 'hauptbild';
    setDownloading((prev) => ({ ...prev, [key]: true }));
    try {
      await downloadProduktbild(`${sumupApiBase}/portfolio/${item._id}/${pfad}`, item.name, art === 'galerie' ? `galerie-${index + 1}` : 'hauptbild');
    } catch (err) {
      setError(`Bild von „${item.name}“ konnte nicht heruntergeladen werden: ${err.message || 'Unbekannter Fehler'}`);
    } finally {
      setDownloading((prev) => ({ ...prev, [key]: false }));
    }
  };

  // Kategorien für Navigation
  const categories = [
    { id: 'alle', label: 'Alle Produkte', icon: Category },
    { id: 'seife', label: 'Seifen', icon: LocalShipping },
    { id: 'werkstuck', label: 'Werkstücke', icon: ShoppingCart },
    { id: 'schmuck', label: 'Schmuck', icon: Category },
    { id: DRUCK3D, label: '3D-Druck', icon: Category },
    { id: DEKO, label: 'Deko-Unikate', icon: Category },
    { id: BILDER, label: 'Bilder', icon: Category },
    { id: PLOTTER, label: 'Plotterarbeiten', icon: Category }
  ];

  // Initialwerte für Formular
  const initialFormData = {
    kategorie: '',
    name: '',
    gramm: '',
    preis: '',
    sale: {
      isOnSale: false,
      discountPercent: 0,
      startsAt: '',
      endsAt: ''
    },
    seife: '',
    aroma: '',
    seifenform: '',
    verpackung: '',
    giessform: '',
    giesswerkstoff: '',
    optional: '',
    reihenfolge: '',
    aktiv: false,
    istMischung: false,
    rohseifenKonfiguration: null,
    abmessungen: {
      laenge: '',
      breite: '',
      hoehe: '',
      durchmesser: ''
    },
    beschreibung: {
      kurz: '',
      lang: '',
      inhaltsstoffe: '',
      anwendung: ''
    },
    schmuckDetails: {
      schmuckTyp: '',
      material: '',
      oberflaeche: '',
      ringgroesse: '',
      kettenlaenge: '',
      nickelhaltig: false,
      steinbesatz: ''
    },
    druckDetails: emptyDruckDetails(),
    dekoDetails: emptyDekoDetails(),
    bildDetails: emptyBildDetails(),
    gpsr: {
      verwendungszweck: '',
      warnhinweise: '',
      zielgruppe: '',
      herstellerAbweichend: false,
      herstellerName: '',
      herstellerAnschrift: '',
      herstellerEmail: ''
    }
  };

  const [formData, setFormData] = useState(initialFormData);

  const getSaleScheduleStatus = (item) => {
    const isOnSale = !!item?.sale?.isOnSale;
    const discountPercent = Number(item?.sale?.discountPercent || 0);

    if (!isOnSale || discountPercent <= 0) {
      return null;
    }

    const now = new Date();
    const startsAt = item?.sale?.startsAt ? new Date(item.sale.startsAt) : null;
    const endsAt = item?.sale?.endsAt ? new Date(item.sale.endsAt) : null;

    const startsValid = startsAt && !Number.isNaN(startsAt.getTime());
    const endsValid = endsAt && !Number.isNaN(endsAt.getTime());

    if (startsValid && now < startsAt) {
      return { label: 'Geplant', color: 'info' };
    }

    if (endsValid && now > endsAt) {
      return { label: 'Abgelaufen', color: 'default' };
    }

    return { label: 'Aktiv', color: 'success' };
  };

  // 🛡️ Guard gegen doppeltes Laden in React Strict Mode
  const hasLoadedRef = useRef(false);

  // Portfolio Items laden
  useEffect(() => {
    // Verhindere doppeltes Laden in Strict Mode
    if (hasLoadedRef.current) {
      console.log("⏭️ AdminPortfolio: Skipping duplicate load (Strict Mode)");
      return;
    }
    
    console.log("🚀 AdminPortfolio: Initial load starting");
    hasLoadedRef.current = true;
    
    const loadData = async () => {
      await loadOptions(); // Erst Optionen laden
      await loadPortfolioItems(); // Dann Portfolio-Items
    };
    loadData();
  }, []);

  // Items nach Kategorie, Status, Sale und Name filtern
  useEffect(() => {
    const filter = { statusFilter, saleFilter, searchTerm };
    setFilteredItems(portfolioItems.filter((item) =>
      (selectedCategory === 'alle' || item.kategorie === selectedCategory) && matchesPortfolioFilter(item, filter)));
  }, [portfolioItems, selectedCategory, statusFilter, saleFilter, searchTerm]);

  const loadPortfolioItems = async (silent = false) => {
    try {
      if (!silent) {
        setLoading(true);
      }
      const response = await portfolioAdminService.getAll();
      setPortfolioItems(response.data || []);
      loadSumupStatus();
    } catch (err) {
      console.error('Fehler beim Laden der Portfolio Items:', err);
      setError('Fehler beim Laden der Portfolio Items');
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  };

  const loadOptions = async () => {
    try {
      // Seife-spezifische Optionen
      const [rohseifen, duftoele, seifenformen, verpackungen] = await Promise.all([
        portfolioAdminService.getSeifenOptions(),
        fetch('/api/duftoele').then(res => res.json()).then(data => data.data?.map(item => item.bezeichnung) || []).catch(() => []),
        portfolioAdminService.getSeifenformOptions(),
        portfolioAdminService.getVerpackungOptions()
      ]);
      
      setSeifenOptions(rohseifen || []);
      setAromaOptions(duftoele || []);
      setSeifenformOptions(seifenformen || []);
      setVerpackungOptions(verpackungen || []);

      // Werkstück-spezifische Optionen
      const [giessformen, giesswerkstoff] = await Promise.all([
        portfolioAdminService.getGiessformOptions(),
        portfolioAdminService.getGiesswerkstoffOptions()
      ]);
      
      console.log('🔍 Geladene Gießformen:', giessformen);
      console.log('🔍 Geladene Gießwerkstoffe:', giesswerkstoff);
      
      // Sortiere Gießformen nach Inventarnummer absteigend (GF035, GF034, ...)
      const sortedGiessformen = (giessformen || []).sort((a, b) => {
        // Extrahiere Nummer aus Inventarnummer (z.B. "GF015" -> 15)
        const numA = parseInt(a.inventarnummer?.replace(/\D/g, '') || '0');
        const numB = parseInt(b.inventarnummer?.replace(/\D/g, '') || '0');
        return numB - numA; // Absteigend sortieren
      });
      
      setGiessformOptions(sortedGiessformen);
      setGiesswerkstoffOptions(giesswerkstoff || []);
    } catch (err) {
      console.error('Fehler beim Laden der Optionen:', err);
    }
  };

  const handleCategorySelect = (categoryId) => {
    setSelectedCategory(categoryId);
    if (isMobile) {
      setMobileMenuOpen(false);
    }
  };

  const handleInputChange = async (e) => {
    const { name, value, type, checked } = e.target;

    // 3D-Druck: Materialwahl und Kinder-Option belegen Beschreibung, Temperatur und Hinweise vor
    if (name === 'druckDetails.material') {
      setFormData(prev => applyDruckMaterial(prev, value));
      return;
    }
    if (name === 'druckDetails.nichtFuerKinder') {
      setFormData(prev => applyNichtFuerKinder(prev, type === 'checkbox' ? checked : value === true));
      return;
    }
    // Deko-Unikate: Lichterkette an/aus ergänzt bzw. entfernt die Batterie-Warnhinweise
    if (name === 'dekoDetails.mitBeleuchtung') {
      setFormData(prev => applyDekoBeleuchtung(prev, type === 'checkbox' ? checked : value === true));
      return;
    }
    // Bilder: Rahmen/Glas an/aus ergänzt bzw. entfernt den Glasbruch-Hinweis
    if (name === 'bildDetails.gerahmt' || name === 'bildDetails.mitGlas') {
      const wert = type === 'checkbox' ? checked : value === true;
      setFormData(prev => applyBildRahmen(prev, name === 'bildDetails.gerahmt' ? { gerahmt: wert } : { mitGlas: wert }));
      return;
    }
    // Spezielle Behandlung für Zahlenfelder um NaN zu vermeiden
    let processedValue = type === 'checkbox' ? checked : value;
    if (name === 'reihenfolge' && value !== '') {
      const numValue = parseInt(value, 10);
      processedValue = isNaN(numValue) ? '' : numValue;
    }

    // Spezialbehandlung: Wenn Gießform gewählt wird, lade Abmessungen automatisch
    if (name === 'giessform' && value) {
      try {
        const selectedGiessform = giessformOptions.find(g => g._id === value);
        if (selectedGiessform) {
          // Konvertiere mm in cm für konsistente Darstellung
          const laengeCm = selectedGiessform.laengeMm ? (selectedGiessform.laengeMm / 10).toFixed(1) : '';
          const breiteCm = selectedGiessform.breiteMm ? (selectedGiessform.breiteMm / 10).toFixed(1) : '';
          const tiefeCm = selectedGiessform.tiefeMm ? (selectedGiessform.tiefeMm / 10).toFixed(1) : '';
          const durchmesserCm = selectedGiessform.durchmesserMm ? (selectedGiessform.durchmesserMm / 10).toFixed(1) : '';
          
          // Berechne Gewicht aus Volumen (1ml Seife ≈ 1g)
          const gewichtGramm = selectedGiessform.volumenMl ? selectedGiessform.volumenMl.toString() : '';
          
          setFormData(prev => ({
            ...prev,
            giessform: value,
            abmessungen: {
              laenge: laengeCm,
              breite: breiteCm,
              hoehe: tiefeCm,
              durchmesser: durchmesserCm
            },
            gramm: gewichtGramm
          }));
          return;
        }
      } catch (err) {
        console.error('Fehler beim Laden der Gießform-Abmessungen:', err);
      }
    }

    if (name.includes('.')) {
      const parts = name.split('.');
      
      // Behandle verschachtelte Strukturen (z.B. rohseifenKonfiguration.gewichtVerteilung.seife1Prozent)
      if (parts.length === 2) {
        const [parent, child] = parts;
        setFormData(prev => ({
          ...prev,
          [parent]: {
            ...prev[parent],
            [child]: processedValue
          }
        }));
      } else if (parts.length === 3) {
        const [parent, middle, child] = parts;
        setFormData(prev => ({
          ...prev,
          [parent]: {
            ...prev[parent],
            [middle]: {
              ...prev[parent]?.[middle],
              [child]: processedValue
            }
          }
        }));
      }
    } else {
      // Wenn Kategorie gewechselt wird: GPSR-Defaults vorbelegen
      if (name === 'kategorie') {
        const gpsrDefaults = {
          seife: {
            verwendungszweck: 'Kosmetisches Reinigungsprodukt zur äußerlichen Anwendung auf der Haut.',
            zielgruppe: 'Geeignet für Erwachsene und Jugendliche ab 14 Jahren.',
            warnhinweise:
              'Nur zur äußerlichen Anwendung.\nBei Kontakt mit den Augen sofort gründlich mit Wasser spülen.\nAußerhalb der Reichweite von Kindern aufbewahren.\nBei anhaltenden Hautreizungen Gebrauch einstellen und ärztlichen Rat einholen.',
          },
          werkstuck: {
            verwendungszweck: 'Dekorationsartikel für Erwachsene.',
            zielgruppe: 'Nicht geeignet für Kinder unter 14 Jahren.',
            warnhinweise:
              `Kein Spielzeug. Nicht geeignet für Kinder unter 14 Jahren.\nKleinteile – Erstickungsgefahr!\n${LEBENSMITTEL_HINWEIS}\nNur zur dekorativen Verwendung bestimmt.`,
          },
          schmuck: {
            verwendungszweck: 'Modeschmuck für Erwachsene, dekoratives Tragen am Körper.',
            zielgruppe: 'Nicht geeignet für Kinder unter 14 Jahren.',
            warnhinweise:
              `Kein Spielzeug. Nicht geeignet für Kinder unter 14 Jahren.\nKleinteile – Erstickungsgefahr!\n${LEBENSMITTEL_HINWEIS}\nBei Hautreaktionen oder allergischen Reaktionen sofort ablegen und ärztlichen Rat einholen.\nNicht beim Schlafen, Duschen, Baden oder Sport tragen.`,
          },
          plotter: {
            verwendungszweck: 'Individuelle Plotterarbeit (Folienmotive auf Textilien und Produkten bzw. Plotterzeichnung) zur persönlichen Gestaltung und Dekoration.',
            zielgruppe: 'Dekorationsartikel für Erwachsene – kein Spielzeug.',
            warnhinweise:
              'Kein Spielzeug.\nNur zur dekorativen Verwendung in trockenen Innenräumen bestimmt.\nVor direkter Sonneneinstrahlung und Feuchtigkeit schützen.',
          },
        };
        const defaults = gpsrDefaults[processedValue];
        const plotterBeschreibung = processedValue === PLOTTER ? {
          kurz: 'Individuelle Plotterarbeiten nach deinen Wünschen – für T-Shirts, Textilien und unsere Produkte. Dein Motiv, dein Name oder dein Spruch: einzigartig für dich gefertigt.',
          lang: 'Bei uns wird dein Wunschmotiv zum Unikat! Mit unserem Plotter schneiden wir Schriftzüge, Namen, Sprüche und Grafiken passgenau aus Folie und bekleben damit T-Shirts, Textilien und viele unserer Produkte. So entsteht ein persönliches Geschenk oder ein individuelles Lieblingsstück, das es nur einmal gibt.\n\nDie Bilder zeigen Beispiele unserer Arbeiten. Jede Plotterarbeit fertigen wir individuell für dich an – Motiv, Farbe, Größe und Material stimmen wir gemeinsam ab. Der Preis richtet sich nach Aufwand und Umfang; bei Preis „auf Anfrage“ erstellen wir dir gerne ein unverbindliches Angebot.\n\nSchreib uns einfach über das Kontaktformular, was du dir vorstellst – wir melden uns zeitnah bei dir.',
          anwendung: 'Textilien erst nach 24 Stunden das erste Mal waschen, auf links drehen und bei max. 30–40 °C waschen. Nicht bügeln direkt auf dem Motiv, keinen Weichspüler und keinen Trockner verwenden.'
        } : null;
        setFormData(prev => ({
          ...prev,
          kategorie: processedValue,
          ...(plotterBeschreibung ? {
            beschreibung: {
              ...prev.beschreibung,
              kurz: prev.beschreibung?.kurz || plotterBeschreibung.kurz,
              lang: prev.beschreibung?.lang || plotterBeschreibung.lang,
              anwendung: prev.beschreibung?.anwendung || plotterBeschreibung.anwendung
            }
          } : {}),
          gpsr: {
            ...prev.gpsr,
            ...(processedValue === DRUCK3D
              ? druckGpsrDefaults(prev.gpsr, prev.druckDetails)
              : processedValue === DEKO
                ? dekoGpsrDefaults(prev.gpsr, prev.dekoDetails)
                : processedValue === BILDER
                  ? bildGpsrDefaults(prev.gpsr, prev.bildDetails)
                  : (defaults || {})),
          },
        }));
        return;
      }

      setFormData(prev => ({
        ...prev,
        [name]: processedValue
      }));
    }
  };

  // Funktionen für Gießformen PDF Export
  const handleOpenGiessformenDialog = async () => {
    setGiessformenExportDialog(true);
    setLoadingGiessformen(true);
    try {
      const apiBase = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';
      const token = localStorage.getItem('token');
      const response = await fetch(`${apiBase}/admin/portfolio/export/giessformen-list`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!response.ok) throw new Error('Fehler beim Laden der Gießformen');
      const data = await response.json();
      setAvailableGiessformen(data.data || []);
      setSelectedGiessformIds([]); // Zurücksetzen der Auswahl
    } catch (error) {
      console.error('Fehler beim Laden der Gießformen:', error);
      alert('Fehler beim Laden der Gießformen');
    } finally {
      setLoadingGiessformen(false);
    }
  };

  const handleCloseGiessformenDialog = () => {
    setGiessformenExportDialog(false);
    setSelectedGiessformIds([]);
  };

  const handleSelectGiessform = (id) => {
    setSelectedGiessformIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleSelectAllGiessformen = () => {
    if (selectedGiessformIds.length === availableGiessformen.length) {
      setSelectedGiessformIds([]);
    } else {
      setSelectedGiessformIds(availableGiessformen.map(form => form.id));
    }
  };

  const handleExportGiessformenPdf = async () => {
    try {
      const apiBase = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';
      const token = localStorage.getItem('token');
      
      const response = await fetch(`${apiBase}/admin/portfolio/export/giessformen-pdf`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          selectedIds: selectedGiessformIds.length > 0 ? selectedGiessformIds : []
        })
      });

      if (!response.ok) throw new Error('PDF Export fehlgeschlagen');
      
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `giessformen_karteikartenausgabe_${new Date().toISOString().slice(0, 10)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      
      handleCloseGiessformenDialog();
    } catch (error) {
      console.error('Fehler beim PDF-Export:', error);
      alert('Fehler beim PDF-Export');
    }
  };

  const handleNew = () => {
    setEditingItem(null);
    setError(null);
    setFormData(initialFormData);
    setOpen(true);
  };

  const handleEdit = (item) => {
    setEditingItem(item);
    setError(null);
    
    // Extrahiere IDs korrekt - Backend kann ObjectId-Objekte oder Strings zurückgeben
    const extractId = (field) => {
      if (!field) return '';
      if (typeof field === 'string') return field;
      if (field._id) return field._id;
      return field.toString ? field.toString() : '';
    };
    
    // Wenn Gießform als Objekt zurückgegeben wird, extrahiere Abmessungen
    let abmessungenFromGiessform = {};
    if (item.giessform && typeof item.giessform === 'object' && item.giessform.laengeMm) {
      abmessungenFromGiessform = {
        laenge: item.giessform.laengeMm ? (item.giessform.laengeMm / 10).toFixed(1) : '',
        breite: item.giessform.breiteMm ? (item.giessform.breiteMm / 10).toFixed(1) : '',
        hoehe: item.giessform.tiefeMm ? (item.giessform.tiefeMm / 10).toFixed(1) : '',
        durchmesser: item.giessform.durchmesserMm ? (item.giessform.durchmesserMm / 10).toFixed(1) : ''
      };
    }
    
    // Vollständige Datenstruktur für das Bearbeiten
    const editFormData = {
      ...initialFormData,
      kategorie: item.kategorie || '',
      name: item.name || '',
      gramm: item.gramm || '',
      preis: item.preis || '',
      sale: {
        isOnSale: !!item.sale?.isOnSale,
        discountPercent: item.sale?.discountPercent || 0,
        startsAt: item.sale?.startsAt ? new Date(item.sale.startsAt).toISOString().slice(0, 16) : '',
        endsAt: item.sale?.endsAt ? new Date(item.sale.endsAt).toISOString().slice(0, 16) : ''
      },
      seife: item.seife || '',
      aroma: item.aroma || '',
      seifenform: item.seifenform || '',
      verpackung: item.verpackung || '',
      giessform: extractId(item.giessform),
      giesswerkstoff: extractId(item.giesswerkstoff),
      optional: item.optional || '',
      reihenfolge: item.reihenfolge || '',
      aktiv: item.aktiv !== undefined ? item.aktiv : false,
      istMischung: item.rohseifenKonfiguration?.verwendeZweiRohseifen || false,
      rohseifenKonfiguration: item.rohseifenKonfiguration || null,
      abmessungen: {
        // Verwende Abmessungen aus Item, falls vorhanden, sonst aus Gießform
        laenge: (item.abmessungen && item.abmessungen.laenge) || abmessungenFromGiessform.laenge || '',
        breite: (item.abmessungen && item.abmessungen.breite) || abmessungenFromGiessform.breite || '',
        hoehe: (item.abmessungen && item.abmessungen.hoehe) || abmessungenFromGiessform.hoehe || '',
        durchmesser: (item.abmessungen && item.abmessungen.durchmesser) || abmessungenFromGiessform.durchmesser || ''
      },
      beschreibung: {
        kurz: (item.beschreibung && item.beschreibung.kurz) || '',
        lang: (item.beschreibung && item.beschreibung.lang) || '',
        inhaltsstoffe: (item.beschreibung && item.beschreibung.inhaltsstoffe) || '',
        anwendung: (item.beschreibung && item.beschreibung.anwendung) || ''
      },
      schmuckDetails: {
        schmuckTyp: item.schmuckDetails?.schmuckTyp || '',
        material: item.schmuckDetails?.material || '',
        oberflaeche: item.schmuckDetails?.oberflaeche || '',
        ringgroesse: item.schmuckDetails?.ringgroesse || '',
        kettenlaenge: item.schmuckDetails?.kettenlaenge || '',
        nickelhaltig: item.schmuckDetails?.nickelhaltig || false,
        steinbesatz: item.schmuckDetails?.steinbesatz || ''
      },
      druckDetails: druckDetailsToForm(item.druckDetails),
      dekoDetails: dekoDetailsToForm(item.dekoDetails),
      bildDetails: bildDetailsToForm(item.bildDetails),
      gpsr: {
        verwendungszweck: item.gpsr?.verwendungszweck || '',
        warnhinweise: item.gpsr?.warnhinweise || '',
        zielgruppe: item.gpsr?.zielgruppe || '',
        herstellerAbweichend: item.gpsr?.herstellerAbweichend || false,
        herstellerName: item.gpsr?.herstellerName || '',
        herstellerAnschrift: item.gpsr?.herstellerAnschrift || '',
        herstellerEmail: item.gpsr?.herstellerEmail || ''
      }
    };
    
    setFormData(editFormData);
    setOpen(true);
  };

  const handleSubmit = async () => {
    try {
      // Bereite die Daten basierend auf der Kategorie vor
      const submitData = { ...formData };
      
      // Stelle sicher, dass verwendeZweiRohseifen korrekt gesetzt ist
      if (submitData.istMischung && submitData.rohseifenKonfiguration) {
        submitData.rohseifenKonfiguration.verwendeZweiRohseifen = true;
      }
      
      if (FIXED_PRICE_CATEGORIES.includes(formData.kategorie) && !(Number(String(submitData.preis).replace(',', '.')) > 0)) {
        setError(`Bitte für das ${{ [DEKO]: 'Deko-Unikat', [BILDER]: 'Bild', [PLOTTER]: 'Plotterarbeit' }[formData.kategorie] || '3D-Druck-Produkt'} einen Verkaufspreis größer 0 angeben.`);
        return;
      }

      const fehlend = [];
      if (!String(submitData.name || '').trim()) fehlend.push('Produktname');
      if (!editingItem && !OPTIONAL_WEIGHT_CATEGORIES.includes(formData.kategorie) && !(Number(String(submitData.gramm).replace(',', '.')) > 0)) fehlend.push('Gewicht (g)');
      if (fehlend.length) {
        setError(`Bitte noch ausfüllen: ${fehlend.join(', ')}.`);
        return;
      }

      if (formData.kategorie === BILDER && submitData.aktiv && !submitData.bildDetails?.rechteBestaetigt) {
        setError('Bitte unter „Bild-Details“ bestätigen, dass die Urheber- und Nutzungsrechte am Motiv vorliegen – sonst kann das Bild nicht aktiv geschaltet werden.');
        return;
      }

      if (submitData.sale?.isOnSale && !(Number(submitData.sale?.discountPercent) > 0)) {
        setError('Sale ist aktiv, aber der Rabatt steht auf 0 %. Bitte einen Rabatt größer 0 % eintragen oder „Sale aktiv“ ausschalten – sonst erscheint das Produkt weder im Shop noch im WhatsApp-/Meta-Katalog als Sale.');
        return;
      }

      // Plotterarbeit ohne Preis = „auf Anfrage“; 0 explizit senden, damit ein alter Preis überschrieben wird
      if (formData.kategorie === PLOTTER && !(Number(String(submitData.preis).replace(',', '.')) > 0)) {
        submitData.preis = '0';
      }

      // Verhindere leere Strings für numerische Werte
      if (!submitData.preis || submitData.preis === '' || submitData.preis === 'NaN') {
        delete submitData.preis; // Behalte alten Wert im Backend
      }
      if (!submitData.gramm || submitData.gramm === '' || submitData.gramm === 'NaN') {
        delete submitData.gramm;
      }
      if (!submitData.reihenfolge || submitData.reihenfolge === '' || submitData.reihenfolge === 'NaN') {
        delete submitData.reihenfolge;
      }

      const normalizedDiscount = Math.max(0, Math.min(100, Number(submitData.sale?.discountPercent) || 0));
      submitData.sale = {
        isOnSale: !!submitData.sale?.isOnSale,
        discountPercent: !!submitData.sale?.isOnSale ? normalizedDiscount : 0,
        startsAt: !!submitData.sale?.isOnSale && submitData.sale?.startsAt ? submitData.sale.startsAt : null,
        endsAt: !!submitData.sale?.isOnSale && submitData.sale?.endsAt ? submitData.sale.endsAt : null
      };
      
      if (['werkstuck', 'schmuck', DRUCK3D, DEKO, BILDER, PLOTTER].includes(formData.kategorie)) {
        // Für Werkstücke, Schmuck, 3D-Druck, Deko-Unikate und Bilder: Setze Seifenfelder auf leere Strings
        submitData.seife = '';
        submitData.aroma = '';
        submitData.seifenform = '';
        submitData.verpackung = '';
        submitData.zusatz = '';
        submitData.optional = '';
        
        // Stelle sicher dass giessform und giesswerkstoff als ObjectId oder undefined gesetzt sind
        // WICHTIG: Leere Strings vermeiden, die zu Validation-Fehlern führen
        if (!submitData.giessform || submitData.giessform === '') {
          delete submitData.giessform;
        }
        if (!submitData.giesswerkstoff || submitData.giesswerkstoff === '') {
          delete submitData.giesswerkstoff;
        }
      } else {
        // Für Seifen: Entferne Werkstückfelder komplett
        delete submitData.giessform;
        delete submitData.giesswerkstoff;
      }
      
      console.log('📤 Sende Portfolio-Daten:', submitData);
      
      // Merke alte Werte für Cache-Invalidierung
      const wasActive = editingItem?.aktiv;
      const willBeActive = submitData.aktiv;
      
      if (editingItem) {
        await portfolioAdminService.update(editingItem._id, submitData);
        
        // Cache bei jedem Update invalidieren (Sale-Status, Preis, etc. können sich geändert haben)
        invalidateProductsCache(`Portfolio Item "${submitData.name}" aktualisiert`);
      } else {
        await portfolioAdminService.create(submitData);
        
        // Bei neuem Item: Cache invalidieren wenn es aktiv erstellt wird
        if (willBeActive) {
          invalidateProductsCache(`Neues Portfolio Item "${submitData.name}" erstellt`);
        }
        
        // Zeige erforderliche Dokumente für neue Produkte
        const requiredDocs = REQUIRED_DOCUMENTS[formData.kategorie] || [];
        const mandatoryDocs = requiredDocs.filter(doc => doc.required);
        if (mandatoryDocs.length > 0) {
          setRequiredDocumentsDialog({
            open: true,
            category: formData.kategorie,
            docTypes: requiredDocs
          });
        }
      }
      
      setOpen(false);
      loadPortfolioItems(true); // Silent reload - kein Loading-State
      setFormData(initialFormData);
    } catch (err) {
      console.error('❌ Fehler beim Speichern:', err);
      setError(err.response?.data?.message || err.message || 'Fehler beim Speichern des Portfolio Items');
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Sind Sie sicher, dass Sie dieses Portfolio Item löschen möchten?')) {
      try {
        // Finde das Item für Logging
        const item = portfolioItems.find(i => i._id === id);
        
        await portfolioAdminService.delete(id);
        
        // Cache invalidieren wenn ein aktives Item gelöscht wird
        if (item?.aktiv) {
          invalidateProductsCache(`Portfolio Item "${item.name}" gelöscht`);
        }
        
        loadPortfolioItems(true); // Silent reload - kein Loading-State
      } catch (err) {
        console.error('Fehler beim Löschen:', err);
        setError('Fehler beim Löschen des Portfolio Items');
      }
    }
  };

  const handleCancel = () => {
    setOpen(false);
    setFormData(initialFormData);
    setEditingItem(null);
  };

  const handleCreateNewAroma = async () => {
    if (!newAromaName.trim()) return;
    
    try {
      await fetch('/api/duftoele', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          bezeichnung: newAromaName.trim(),
          beschreibung: newAromaDescription.trim()
        })
      });
      
      setShowCreateAroma(false);
      setNewAromaName('');
      setNewAromaDescription('');
      loadOptions();
      
      setFormData(prev => ({
        ...prev,
        aroma: newAromaName.trim()
      }));
    } catch (err) {
      console.error('Fehler beim Erstellen des Duftöls:', err);
      setError('Fehler beim Erstellen des neuen Duftöls');
    }
  };

  const handleCreateNewSeife = async () => {
    if (!newSeifeName.trim()) return;
    
    try {
      await fetch('/api/rohseife', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: newSeifeName.trim(),
          beschreibung: newSeifeDescription.trim()
        })
      });
      
      setShowCreateSeife(false);
      setNewSeifeName('');
      setNewSeifeDescription('');
      loadOptions();
      
      setFormData(prev => ({
        ...prev,
        seife: newSeifeName.trim()
      }));
    } catch (err) {
      console.error('Fehler beim Erstellen der Rohseife:', err);
      setError('Fehler beim Erstellen der neuen Rohseife');
    }
  };

  // Bild-Upload Funktionen
  const handleImageUpload = async (productId, file, imageType = 'hauptbild') => {
    if (!file) return;
    
    setUploadingImages(prev => ({ ...prev, [`${productId}_${imageType}`]: true }));
    
    try {
      // Handyfotos vor dem Upload verkleinern (sonst zu groß für Server und Produktdatenbank)
      const uploadFile = await shrinkImageForUpload(file);
      const formData = new FormData();
      formData.append('image', uploadFile);
      formData.append('isHauptbild', imageType === 'hauptbild' ? 'true' : 'false');  // Backend erwartet isHauptbild
      
      await portfolioAdminService.uploadImage(productId, formData);
      
      // ⚡ OPTIMIERUNG: Nur das betroffene Item aktualisieren statt alles neu zu laden
      const response = await portfolioAdminService.getById(productId);
      const updatedItem = response.data || response; // Extrahiere data aus Response
      setPortfolioItems(prevItems => 
        prevItems.map(item => item._id === productId
          ? { ...updatedItem, hatHauptbild: imageType === 'hauptbild' ? true : item.hatHauptbild }
          : item)
      );
    } catch (err) {
      console.error('Fehler beim Upload:', err);
      setError(`Bild „${file.name}“ konnte nicht hochgeladen werden: ${err.message || 'Unbekannter Fehler'}`);
    } finally {
      setUploadingImages(prev => ({ ...prev, [`${productId}_${imageType}`]: false }));
    }
  };

  const handleImageDelete = async (productId, imageType, imageIndex = '') => {
    if (window.confirm('Möchten Sie dieses Bild wirklich löschen?')) {
      try {
        await portfolioAdminService.deleteImage(productId, imageType, imageIndex);
        
        // ⚡ OPTIMIERUNG: Nur das betroffene Item aktualisieren statt alles neu zu laden
        const response = await portfolioAdminService.getById(productId);
        const updatedItem = response.data || response; // Extrahiere data aus Response
        setPortfolioItems(prevItems => 
          prevItems.map(item => item._id === productId
            ? { ...updatedItem, hatHauptbild: imageType === 'hauptbild' ? false : item.hatHauptbild }
            : item)
        );
      } catch (err) {
        console.error('Fehler beim Löschen:', err);
        setError('Fehler beim Löschen des Bildes');
      }
    }
  };

  // Render Navigation
  const renderNavigation = () => (
    <List>
      {/* Suche nach Produktname */}
      <ListItem sx={{ px: 2, pt: 2, pb: 0 }}>
        <TextField
          fullWidth
          size="small"
          type="search"
          placeholder="Produktname suchen"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          onKeyDown={(e) => {
            // Mobil: Enter/„Suchen“ schließt das Filter-Menü und zeigt die Treffer
            if (e.key === 'Enter' && isMobile) setMobileMenuOpen(false);
          }}
          inputProps={{ 'aria-label': 'Produktname suchen', enterKeyHint: 'search' }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            ),
            endAdornment: searchTerm ? (
              <InputAdornment position="end">
                <IconButton size="small" aria-label="Suche löschen" onClick={() => setSearchTerm('')}>
                  <ClearIcon fontSize="small" />
                </IconButton>
              </InputAdornment>
            ) : null
          }}
        />
      </ListItem>

      {/* Status Filter ganz oben */}
      <ListItem sx={{ flexDirection: 'column', alignItems: 'stretch', px: 2, py: 2 }}>
        <Typography variant="subtitle2" sx={{ fontWeight: 'bold', mb: 1.5 }}>
          Status:
        </Typography>
        <ToggleButtonGroup
          value={statusFilter}
          exclusive
          onChange={(event, newValue) => newValue && setStatusFilter(newValue)}
          size="small"
          fullWidth
          sx={{ 
            mb: 0.5,
            '& .MuiToggleButton-root': {
              py: 0.75,
              fontSize: '0.875rem'
            }
          }}
        >
          <ToggleButton value="alle">
            Alle
          </ToggleButton>
          <ToggleButton value="aktiv">
            ✅<br/>Aktiv
          </ToggleButton>
          <ToggleButton value="inaktiv">
            🚫<br/>Inaktiv
          </ToggleButton>
        </ToggleButtonGroup>

        <Typography variant="subtitle2" sx={{ fontWeight: 'bold', mt: 2, mb: 1.5 }}>
          Sale:
        </Typography>
        <ToggleButtonGroup
          value={saleFilter}
          exclusive
          onChange={(event, newValue) => newValue && setSaleFilter(newValue)}
          size="small"
          fullWidth
          sx={{
            '& .MuiToggleButton-root': {
              py: 0.75,
              fontSize: '0.875rem'
            }
          }}
        >
          <ToggleButton value="alle">
            Alle
          </ToggleButton>
          <ToggleButton value="sale">
            Sale
          </ToggleButton>
        </ToggleButtonGroup>
      </ListItem>
      <Divider />
      
      <ListItem>
        <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
          Portfolio Kategorien
        </Typography>
      </ListItem>
      <Divider />
      {categories.map((category) => {
        const IconComponent = category.icon;
        const inKategorie = category.id === 'alle'
          ? portfolioItems
          : portfolioItems.filter(item => item.kategorie === category.id);
        const filterAktiv = statusFilter !== 'alle' || saleFilter !== 'alle' || searchTerm.trim() !== '';
        const count = inKategorie.filter((item) => matchesPortfolioFilter(item, { statusFilter, saleFilter, searchTerm })).length;
        
        return (
          <ListItem key={category.id} disablePadding>
            <ListItemButton
              selected={selectedCategory === category.id}
              onClick={() => handleCategorySelect(category.id)}
            >
              <ListItemIcon>
                <IconComponent />
              </ListItemIcon>
              <ListItemText 
                primary={category.label}
                secondary={filterAktiv ? `${count} von ${inKategorie.length} Artikel` : `${count} Artikel`}
              />
            </ListItemButton>
          </ListItem>
        );
      })}
    </List>
  );

  if (loading) {
    return (
      <Container maxWidth="xl" sx={{ py: 4 }}>
        <Box sx={{ mb: 4 }}>
          <Skeleton variant="text" width={200} height={40} />
          <Skeleton variant="text" width={300} height={24} sx={{ mt: 1 }} />
        </Box>
        <Grid container spacing={3}>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((item) => (
            <Grid item xs={12} sm={6} md={4} lg={3} key={item}>
              <Card>
                <Skeleton variant="rectangular" height={200} />
                <CardContent>
                  <Skeleton variant="text" width="80%" height={28} />
                  <Skeleton variant="text" width="60%" height={20} sx={{ mt: 1 }} />
                  <Skeleton variant="text" width="40%" height={20} sx={{ mt: 0.5 }} />
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      </Container>
    );
  }

  return (
    // Die ganze Seite scrollt normal (kein eigener 100vh-Scrollbereich unter der Menüleiste – der hat am Handy
    // Menüleiste und Kopf oben abgeschnitten, ohne dass man wieder hochscrollen konnte).
    <Box sx={{ display: 'flex', alignItems: 'flex-start' }}>
      {/* Desktop Sidebar - bleibt unter der Menüleiste stehen */}
      {!isMobile && (
        <Box sx={{ 
          width: 240, 
          flexShrink: 0, 
          bgcolor: 'grey.50', 
          borderRight: '1px solid', 
          borderColor: 'divider',
          overflowY: 'auto',
          position: 'sticky',
          top: 'calc(64px + env(safe-area-inset-top))',
          height: 'calc(100dvh - 64px - env(safe-area-inset-top))'
        }}>
          {renderNavigation()}
        </Box>
      )}

      {/* Fixiertes Filter-Symbol (Mobile) */}
      {isMobile && (
        <IconButton
          onClick={() => setMobileMenuOpen(true)}
          sx={{ 
            position: 'fixed', 
            top: 'calc(70px + env(safe-area-inset-top))', 
            left: 'calc(16px + env(safe-area-inset-left))', 
            zIndex: 1000,
            bgcolor: 'primary.main',
            color: 'white',
            boxShadow: 3,
            width: 48,
            height: 48,
            '&:hover': {
              bgcolor: 'primary.dark'
            }
          }}
        >
          <FilterIcon />
        </IconButton>
      )}

      {/* Filter Drawer (50% Breite) */}
      <Drawer
        anchor="left"
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        sx={{ display: { xs: 'block', md: 'none' } }}
        PaperProps={{ 
          sx: { 
            width: '50vw',
            minWidth: 200,
            maxWidth: 300
          } 
        }}
      >
        {renderNavigation()}
      </Drawer>

      {/* Main Content */}
      <Box sx={{ flexGrow: 1, minWidth: 0, p: { xs: 0, sm: 2, md: 3 } }}>
        <Paper sx={{ p: { xs: 1.5, sm: 2, md: 3 }, m: { xs: 0, sm: 0 }, borderRadius: { xs: 0, sm: 1 } }}>
          {/* Header */}
          <Box sx={{ 
            display: 'flex', 
            justifyContent: 'space-between', 
            alignItems: { xs: 'flex-start', sm: 'center' },
            flexDirection: { xs: 'column', sm: 'row' },
            gap: { xs: 1.5, sm: 0 },
            mb: { xs: 2, md: 3 } 
          }}>
            <Box>
              <Typography variant="h5" sx={{ 
                fontWeight: 'bold',
                fontSize: { xs: '1.25rem', sm: '1.5rem' }
              }}>
                Portfolio Verwaltung
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ fontSize: { xs: '0.875rem', sm: '0.875rem' } }}>
                {selectedCategory === 'alle' ? 'Alle Produkte' : 
                 categories.find(c => c.id === selectedCategory)?.label} 
                ({filteredItems.length} Artikel)
              </Typography>
              {searchTerm.trim() && (
                <Chip
                  icon={<SearchIcon />}
                  label={`Suche: „${searchTerm.trim()}“`}
                  onDelete={() => setSearchTerm('')}
                  size="small"
                  color="primary"
                  variant="outlined"
                  sx={{ mt: 0.5 }}
                />
              )}
            </Box>
            <Box sx={{ display: 'flex', gap: 1, flexDirection: { xs: 'column', sm: 'row' }, width: { xs: '100%', sm: 'auto' } }}>
              <Button
                variant={sumupChangeCount > 0 ? 'contained' : 'outlined'}
                color={sumupChangeCount > 0 ? 'warning' : 'primary'}
                startIcon={<FileDownloadIcon />}
                size={isMobile ? 'small' : 'medium'}
                fullWidth={isMobile}
                disabled={sumupStatus !== null && sumupChangeCount === 0}
                onClick={() => setSumupDialog({ open: true, nurAenderungen: true })}
              >
                {sumupStatus === null ? 'SumUp: Änderungen' : `SumUp: Änderungen (${sumupChangeCount})`}
              </Button>
              <Button
                variant="outlined"
                startIcon={<FileDownloadIcon />}
                size={isMobile ? 'small' : 'medium'}
                fullWidth={isMobile}
                onClick={() => setSumupDialog({ open: true, nurAenderungen: false })}
              >
                SumUp: alle
              </Button>
              <Button
                variant="outlined"
                startIcon={<FileDownloadIcon />}
                size={isMobile ? 'small' : 'medium'}
                fullWidth={isMobile}
                onClick={handleOpenGiessformenDialog}
              >
                Gießformen PDF
              </Button>
              <Button
                variant="outlined"
                startIcon={<FileDownloadIcon />}
                size={isMobile ? 'small' : 'medium'}
                fullWidth={isMobile}
                onClick={() => setFeedDialogOpen(true)}
              >
                WhatsApp-/Meta-Katalog
              </Button>
              <Button
                variant="contained"
                startIcon={isMobile ? null : <AddIcon />}
                onClick={handleNew}
                size={isMobile ? 'small' : 'medium'}
                fullWidth={isMobile}
                sx={{ minWidth: { xs: '100%', sm: 'auto' } }}
              >
                {isMobile ? '+ Neues Produkt' : 'Neues Produkt'}
              </Button>
            </Box>
          </Box>

          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}

          {sumupStatus && (sumupChangeCount > 0 || sumupStatus.entfernt.length > 0) && (
            <Alert severity="info" sx={{ mb: 2 }}>
              {sumupChangeCount > 0 && (
                <>
                  SumUp: {sumupChangeCount === 1 ? '1 Produkt ist' : `${sumupChangeCount} Produkte sind`} neu oder geändert – „SumUp: Änderungen“ herunterladen und in SumUp importieren.
                </>
              )}
              {sumupStatus.entfernt.length > 0 && (
                <> {' '}Gelöscht und in SumUp bitte manuell entfernen: {shortList(sumupStatus.entfernt)}.</>
              )}
            </Alert>
          )}

          {(() => {
            const missing = portfolioItems.filter((item) => metaCatalogIssues(item).length > 0);
            if (!missing.length) return null;
            return (
              <Alert severity="warning" sx={{ mb: 2 }}>
                {missing.length === 1 ? '1 aktives Produkt wird' : `${missing.length} aktive Produkte werden`} nicht in den
                WhatsApp-/Meta-Katalog übertragen, weil Hauptbild oder Preis fehlen: {missing.map((item) => item.name).join(', ')}.
                Meta akzeptiert nur Produkte mit Bild und Preis.
              </Alert>
            );
          })()}

          {/* Cards Grid */}
          <Grid container spacing={{ xs: 1.5, sm: 2, md: 3 }}>
            {filteredItems.map((item) => (
              <Grid item xs={12} sm={6} md={4} lg={3} key={item._id}>
                <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                  {/* Product Image mit Upload */}
                  <Box sx={{ position: 'relative' }}>
                    <CardMedia
                      component="img"
                      sx={{ height: { xs: 180, sm: 200 }, objectFit: 'cover' }}
                      image={item.hatHauptbild === false
                        ? getPlaceholderImage('Kein Hauptbild')
                        : getImageUrl(item.bilder?.hauptbild) || getPlaceholderImage('Kein Bild')}
                      alt={item.name}
                      onError={(e) => {
                        console.log('Bild konnte nicht geladen werden:', item.bilder?.hauptbild);
                        e.target.src = getPlaceholderImage('Fehler beim Laden');
                      }}
                    />
                    
                    {/* Hauptbild Upload Button */}
                    <Box sx={{ 
                      position: 'absolute', 
                      top: 8, 
                      right: 8, 
                      display: 'flex', 
                      flexDirection: 'column',
                      gap: 1
                    }}>
                      <input
                        id={`hauptbild-upload-${item._id}`}
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          const file = e.target.files[0];
                          e.target.value = ''; // dieselbe Datei kann erneut gewählt werden
                          if (file) handleImageUpload(item._id, file, 'hauptbild');
                        }}
                      />
                      <label htmlFor={`hauptbild-upload-${item._id}`}>
                        <IconButton 
                          component="span" 
                          size="small"
                          sx={{ 
                            bgcolor: 'rgba(255,255,255,0.9)', 
                            '&:hover': { bgcolor: 'white' }
                          }}
                          disabled={uploadingImages[`${item._id}_hauptbild`]}
                        >
                          <CameraIcon fontSize="small" />
                        </IconButton>
                      </label>
                      
                      {item.bilder?.hauptbild && (
                        <IconButton 
                          size="small"
                          sx={{ 
                            bgcolor: 'rgba(255,255,255,0.9)', 
                            '&:hover': { bgcolor: 'white' }
                          }}
                          onClick={() => handleImageDelete(item._id, 'hauptbild')}
                        >
                          <DeleteIcon fontSize="small" color="error" />
                        </IconButton>
                      )}

                      {item.bilder?.hauptbild && item.hatHauptbild !== false && (
                        <Tooltip title="Hauptbild herunterladen">
                          <span>
                            <IconButton
                              size="small"
                              aria-label="Hauptbild herunterladen"
                              sx={{ bgcolor: 'rgba(255,255,255,0.9)', '&:hover': { bgcolor: 'white' } }}
                              disabled={!!downloading[`${item._id}_hauptbild`]}
                              onClick={() => handleImageDownload(item, 'hauptbild')}
                            >
                              <DownloadIcon fontSize="small" color="primary" />
                            </IconButton>
                          </span>
                        </Tooltip>
                      )}
                    </Box>
                  </Box>
                  
                  <CardContent sx={{ flexGrow: 1, p: { xs: 1.5, sm: 2 } }}>
                    {metaCatalogIssues(item).length > 0 && (
                      <Alert severity="warning" sx={{ mb: 1, py: 0, '& .MuiAlert-message': { fontSize: '0.8rem' } }}>
                        Nicht im WhatsApp-/Meta-Katalog: {metaCatalogIssues(item).join(' und ')}.
                      </Alert>
                    )}
                    {/* Category Badge */}
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1 }}>
                      <Chip 
                        label={PRODUCT_CATEGORY_LABELS[item.kategorie] || item.kategorie || 'Unbekannt'} 
                        size="small"
                        color={item.kategorie === 'seife' ? 'primary' : 'secondary'}
                      />
                      <Box sx={{ display: 'flex', gap: 0.5 }}>
                        {item.sale?.isOnSale && Number(item.sale?.discountPercent) > 0 && (
                          <Chip
                            label={`Sale ${Number(item.sale.discountPercent).toFixed(0)}%`}
                            size="small"
                            color="warning"
                          />
                        )}
                        {(() => {
                          const saleStatus = getSaleScheduleStatus(item);
                          if (!saleStatus) return null;

                          return (
                            <Chip
                              label={saleStatus.label}
                              size="small"
                              color={saleStatus.color}
                              variant="outlined"
                            />
                          );
                        })()}
                        <Chip 
                          label={item.aktiv ? 'Aktiv' : 'Inaktiv'} 
                          size="small"
                          color={item.aktiv ? 'success' : 'default'}
                        />
                      </Box>
                    </Box>
                    
                    {/* Product Name */}
                    <Typography variant="h6" component="h3" sx={{ 
                      fontWeight: 'bold', 
                      mb: 1, 
                      fontSize: { xs: '1rem', sm: '1.1rem' },
                      lineHeight: 1.3
                    }}>
                      {item.name}
                    </Typography>
                    
                    {/* Product Details */}
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 1, fontSize: { xs: '0.8rem', sm: '0.875rem' } }}>
                      {item.kategorie === 'seife' && (
                        <>
                          {item.seife} • {item.aroma} • {item.gramm}g
                        </>
                      )}
                      {item.kategorie === 'werkstuck' && (
                        <>
                          {item.gramm}g<br/>
                          {item.abmessungen && (
                            <>Abmessungen: {item.abmessungen.laenge}x{item.abmessungen.breite}x{item.abmessungen.hoehe}cm</>
                          )}
                        </>
                      )}
                      {item.kategorie === DEKO && (
                        <>
                          {[dekoDetailsSummary(item.dekoDetails), item.gramm ? `${item.gramm}g` : ''].filter(Boolean).join(' • ')}
                          {item.abmessungen && (item.abmessungen.laenge > 0 || item.abmessungen.breite > 0 || item.abmessungen.hoehe > 0) && (
                            <><br/>Abmessungen: {item.abmessungen.laenge}x{item.abmessungen.breite}x{item.abmessungen.hoehe}cm</>
                          )}
                        </>
                      )}
                      {item.kategorie === BILDER && (
                        <>
                          {bildDetailsSummary(item.bildDetails)}
                          {formatBildMasse(item.abmessungen) && <><br/>Maße: {formatBildMasse(item.abmessungen)}</>}
                          {item.aktiv && !item.bildDetails?.rechteBestaetigt && <><br/>⚠️ Motivrechte nicht bestätigt</>}
                        </>
                      )}
                      {item.kategorie === DRUCK3D && (
                        <>
                          {[druckDetailsSummary(item.druckDetails), item.gramm ? `${item.gramm}g` : ''].filter(Boolean).join(' • ')}
                          {item.abmessungen && (item.abmessungen.laenge > 0 || item.abmessungen.breite > 0 || item.abmessungen.hoehe > 0) && (
                            <><br/>Abmessungen: {item.abmessungen.laenge}x{item.abmessungen.breite}x{item.abmessungen.hoehe}cm</>
                          )}
                        </>
                      )}
                    </Typography>
                    
                    {/* Price */}
                    {item.sale?.isOnSale && Number(item.sale?.discountPercent) > 0 ? (
                      <Box>
                        <Typography variant="body2" color="text.secondary" sx={{ textDecoration: 'line-through' }}>
                          €{Number(item.preis || 0).toFixed(2)}
                        </Typography>
                        <Typography variant="h6" color="warning.main" sx={{ 
                          fontWeight: 'bold',
                          fontSize: { xs: '1.1rem', sm: '1.25rem' }
                        }}>
                          €{(Number(item.preis || 0) * (1 - (Number(item.sale?.discountPercent || 0) / 100))).toFixed(2)}
                        </Typography>
                      </Box>
                    ) : (
                      <Typography variant="h6" color="primary" sx={{ 
                        fontWeight: 'bold',
                        fontSize: { xs: '1.1rem', sm: '1.25rem' }
                      }}>
                        €{Number(item.preis || 0).toFixed(2)}
                      </Typography>
                    )}
                    
                    {/* Gallery Images Upload */}
                    <Box sx={{ mt: 1 }}>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5, fontSize: { xs: '0.7rem', sm: '0.75rem' } }}>
                        Galerie ({item.bilder?.galerie?.length || 0}):
                      </Typography>
                      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(50px, 1fr))', gap: { xs: 0.5, sm: 1 }, maxWidth: '100%' }}>
                        {/* Vorhandene Galeriebilder */}
                        {item.bilder?.galerie && item.bilder.galerie.slice(0, 4).map((img, index) => (
                          <Box key={index} sx={{ position: 'relative' }}>
                            <img 
                              src={getImageUrl(img) || getPlaceholderImage('Kein Bild')}
                              alt={`Galerie ${index + 1}`}
                              style={{
                                width: '100%',
                                aspectRatio: '1',
                                objectFit: 'cover',
                                borderRadius: '4px',
                                border: '1px solid #ddd'
                              }}
                            />
                            <IconButton
                              size="small"
                              sx={{ 
                                position: 'absolute',
                                top: -8,
                                right: -8,
                                width: 16,
                                height: 16,
                                bgcolor: 'error.main',
                                color: 'white',
                                '&:hover': { bgcolor: 'error.dark' }
                              }}
                              onClick={() => handleImageDelete(item._id, 'galerie', index)}
                            >
                              <DeleteIcon sx={{ fontSize: 10 }} />
                            </IconButton>
                            <IconButton
                              size="small"
                              aria-label={`Galeriebild ${index + 1} herunterladen`}
                              title="Herunterladen"
                              sx={{
                                position: 'absolute',
                                bottom: -8,
                                left: -8,
                                width: 20,
                                height: 20,
                                bgcolor: 'primary.main',
                                color: 'white',
                                '&:hover': { bgcolor: 'primary.dark' }
                              }}
                              disabled={!!downloading[`${item._id}_galerie_${index}`]}
                              onClick={() => handleImageDownload(item, 'galerie', index)}
                            >
                              <DownloadIcon sx={{ fontSize: 13 }} />
                            </IconButton>
                          </Box>
                        ))}
                        {/* Upload Button für Galerie */}
                        <input
                          id={`galerie-upload-${item._id}`}
                          type="file"
                          accept="image/*"
                          multiple
                          style={{ display: 'none' }}
                          onChange={async (e) => {
                            const files = Array.from(e.target.files);
                            e.target.value = ''; // dieselbe Datei kann erneut gewählt werden
                            // Nacheinander hochladen, damit sich gleichzeitige Uploads nicht gegenseitig überschreiben
                            for (const file of files) {
                              await handleImageUpload(item._id, file, 'galerie');
                            }
                          }}
                        />
                        <label htmlFor={`galerie-upload-${item._id}`}>
                          <Box sx={{ 
                            width: item.bilder?.galerie?.length > 0 ? '100%' : '50%',
                            aspectRatio: '1',
                            border: '2px dashed #ccc',
                            borderRadius: '4px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            '&:hover': { borderColor: 'primary.main' }
                          }}>
                            <AddIcon sx={{ fontSize: 16, color: 'grey.600' }} />
                          </Box>
                        </label>
                      </Box>
                    </Box>
                  </CardContent>
                  
                  <CardActions sx={{ p: { xs: 1, sm: 2 }, pt: 0, gap: 0.5 }}>
                    <Button
                      size="small"
                      startIcon={isMobile ? null : <EditIcon />}
                      onClick={() => handleEdit(item)}
                      variant="outlined"
                      fullWidth={isMobile}
                      sx={{ 
                        fontSize: { xs: '0.75rem', sm: '0.875rem' },
                        py: { xs: 0.5, sm: 0.75 }
                      }}
                    >
                      {isMobile ? 'Edit' : 'Bearbeiten'}
                    </Button>
                    <IconButton
                      size="small"
                      onClick={() => handleDelete(item._id)}
                      color="error"
                      sx={{ minWidth: { xs: 36, sm: 40 } }}
                    >
                      <DeleteIcon />
                    </IconButton>
                  </CardActions>
                </Card>
              </Grid>
            ))}
          </Grid>

          {filteredItems.length === 0 && (
            <Box sx={{ textAlign: 'center', py: 4 }}>
              <Typography variant="h6" color="text.secondary">
                Keine Produkte gefunden
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {searchTerm.trim()
                  ? `Kein Produktname enthält „${searchTerm.trim()}“.`
                  : selectedCategory === 'alle' 
                  ? 'Es wurden noch keine Produkte erstellt.' 
                  : `Keine Produkte in der Kategorie "${categories.find(c => c.id === selectedCategory)?.label}" gefunden.`
                }
              </Typography>
              {searchTerm.trim() ? (
                <Button variant="outlined" startIcon={<ClearIcon />} onClick={() => setSearchTerm('')} sx={{ mt: 2 }}>
                  Suche löschen
                </Button>
              ) : (
              <Button 
                variant="outlined" 
                startIcon={<AddIcon />} 
                onClick={handleNew}
                sx={{ mt: 2 }}
              >
                Erstes Produkt erstellen
              </Button>
              )}
            </Box>
          )}
        </Paper>
      </Box>

      {/* Hauptdialog für Produkt erstellen/bearbeiten */}
      <Dialog
        open={open}
        onClose={handleCancel}
        maxWidth="md"
        fullWidth
        PaperProps={{ sx: { height: '90vh' } }}
      >
        <DialogTitle>
          {editingItem ? 'Produkt bearbeiten' : 'Neues Produkt erstellen'}
        </DialogTitle>
        <DialogContent sx={{ pt: 3 }}>
          <Grid container spacing={2}>
            {error && (
              <Grid item xs={12} sx={{ position: 'sticky', top: 0, zIndex: 3 }}>
                <Alert severity="error" variant="filled" onClose={() => setError(null)}>{error}</Alert>
              </Grid>
            )}
            {/* Kategorie Auswahl als erstes */}
            <Grid item xs={12}>
              <Typography variant="h6" sx={{ mb: 2, fontWeight: 'bold' }}>
                Produktkategorie auswählen
              </Typography>
              <FormControl fullWidth required>
                <InputLabel>Kategorie</InputLabel>
                <Select
                  name="kategorie"
                  value={formData.kategorie}
                  onChange={handleInputChange}
                  label="Kategorie"
                >
                  <MenuItem value="seife">Seife</MenuItem>
                  <MenuItem value="werkstuck">Werkstück (Gips/Deko)</MenuItem>
                  <MenuItem value="schmuck">Schmuck</MenuItem>
                  <MenuItem value={DRUCK3D}>3D-Druck</MenuItem>
                  <MenuItem value={DEKO}>Deko-Unikat (z. B. Holz, Lichterkette)</MenuItem>
                  <MenuItem value={BILDER}>Bild (Original oder Druck)</MenuItem>
                  <MenuItem value={PLOTTER}>Plotterarbeit (individuell, nach Kundenwunsch)</MenuItem>
                </Select>
                <FormHelperText>
                  Wählen Sie zuerst die Produktkategorie. Je nach Auswahl werden unterschiedliche Felder angezeigt.
                </FormHelperText>
              </FormControl>
            </Grid>

            {/* Gemeinsame Grundfelder für alle Kategorien */}
            {formData.kategorie && (
              <>
                <Grid item xs={12}>
                  <Typography variant="h6" sx={{ mt: 2, mb: 1, fontWeight: 'bold' }}>
                    Grundinformationen
                  </Typography>
                </Grid>
                
                <Grid item xs={12} sm={6}>
                  <TextField
                    fullWidth
                    label="Produktname"
                    name="name"
                    value={formData.name}
                    onChange={handleInputChange}
                    required
                    helperText="Name des Produkts"
                  />
                </Grid>

                <Grid item xs={12} sm={3}>
                  <TextField
                    fullWidth
                    label={OPTIONAL_WEIGHT_CATEGORIES.includes(formData.kategorie) ? 'Gewicht (g, optional)' : 'Gewicht (g)'}
                    name="gramm"
                    type="number"
                    value={formData.gramm}
                    onChange={handleInputChange}
                    required={!OPTIONAL_WEIGHT_CATEGORIES.includes(formData.kategorie)}
                    inputProps={{ min: 1 }}
                    helperText={formData.kategorie === DRUCK3D ? 'Gewicht des fertigen Drucks in Gramm' : formData.kategorie === DEKO ? 'Optional – Gewicht des fertigen Stücks in Gramm' : formData.kategorie === BILDER ? 'Optional – Gewicht inkl. Rahmen (für den Versand)' : formData.kategorie === PLOTTER ? 'Optional – Gewicht für den Versand' : 'Gewicht in Gramm'}
                  />
                </Grid>

                <Grid item xs={12} sm={3}>
                  <TextField
                    fullWidth
                    label="Preis (€)"
                    name="preis"
                    type="number"
                    value={formData.preis}
                    onChange={handleInputChange}
                    required={formData.kategorie !== 'werkstuck' && formData.kategorie !== PLOTTER}
                    disabled={formData.kategorie === 'werkstuck'}
                    inputProps={{ 
                      min: 0, 
                      step: 0.01,
                      readOnly: formData.kategorie === 'werkstuck'
                    }}
                    helperText={
                      formData.kategorie === 'werkstuck' 
                        ? "Wird automatisch in der Warenberechnung ermittelt"
                        : formData.kategorie === PLOTTER
                          ? "Fester Preis oder 0 / leer lassen für „Preis auf Anfrage“"
                          : FIXED_PRICE_CATEGORIES.includes(formData.kategorie)
                          ? "Fester Endpreis für Kunden – keine Preisberechnung nötig"
                          : "Verkaufspreis"
                    }
                  />
                </Grid>

                <Grid item xs={12} sm={3}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={!!formData.sale?.isOnSale}
                        onChange={handleInputChange}
                        name="sale.isOnSale"
                      />
                    }
                    label="Sale aktiv"
                  />
                </Grid>

                <Grid item xs={12} sm={3}>
                  <TextField
                    fullWidth
                    label="Rabatt (%)"
                    name="sale.discountPercent"
                    type="number"
                    value={formData.sale?.discountPercent ?? 0}
                    onChange={handleInputChange}
                    disabled={!formData.sale?.isOnSale}
                    inputProps={{ min: 0, max: 100, step: 1 }}
                    helperText={formData.sale?.isOnSale ? '0 bis 100 Prozent' : 'Sale ist deaktiviert'}
                  />
                </Grid>

                <Grid item xs={12} sm={6}>
                  <TextField
                    fullWidth
                    label="Sale von"
                    name="sale.startsAt"
                    type="datetime-local"
                    value={formData.sale?.startsAt || ''}
                    onChange={handleInputChange}
                    disabled={!formData.sale?.isOnSale}
                    InputLabelProps={{ shrink: true }}
                    helperText={formData.sale?.isOnSale ? 'Optional: Startzeitpunkt' : 'Sale ist deaktiviert'}
                  />
                </Grid>

                <Grid item xs={12} sm={6}>
                  <TextField
                    fullWidth
                    label="Sale bis"
                    name="sale.endsAt"
                    type="datetime-local"
                    value={formData.sale?.endsAt || ''}
                    onChange={handleInputChange}
                    disabled={!formData.sale?.isOnSale}
                    InputLabelProps={{ shrink: true }}
                    helperText={formData.sale?.isOnSale ? 'Optional: Endzeitpunkt' : 'Sale ist deaktiviert'}
                  />
                </Grid>
              </>
            )}

            {/* Seife-spezifische Felder */}
            {formData.kategorie === 'seife' && (
              <>
                <Grid item xs={12}>
                  <Typography variant="h6" sx={{ mt: 2, mb: 1, fontWeight: 'bold' }}>
                    Seife-Konfiguration
                  </Typography>
                </Grid>
                
                <Grid item xs={12} sm={6}>
                  <FormControl fullWidth>
                    <InputLabel>Rohseife</InputLabel>
                    <Select
                      name="seife"
                      value={formData.seife}
                      onChange={(e) => {
                        if (e.target.value === '__CREATE_NEW__') {
                          setShowCreateSeife(true);
                        } else {
                          handleInputChange(e);
                        }
                      }}
                      label="Rohseife"
                      required
                    >
                      {seifenOptions.map(option => (
                        <MenuItem key={option} value={option}>{option}</MenuItem>
                      ))}
                      <MenuItem key="__CREATE_NEW__" value="__CREATE_NEW__" sx={{ fontStyle: 'italic', color: 'primary.main' }}>
                        + Neue Rohseife erstellen...
                      </MenuItem>
                    </Select>
                  </FormControl>
                </Grid>

                <Grid item xs={12} sm={6}>
                  <FormControl fullWidth>
                    <InputLabel>Aroma</InputLabel>
                    <Select
                      name="aroma"
                      value={formData.aroma}
                      onChange={(e) => {
                        if (e.target.value === '__CREATE_NEW__') {
                          setShowCreateAroma(true);
                        } else {
                          handleInputChange(e);
                        }
                      }}
                      label="Aroma"
                      required
                    >
                      {aromaOptions.map(option => (
                        <MenuItem key={option} value={option}>{option}</MenuItem>
                      ))}
                      <MenuItem key="__CREATE_NEW__" value="__CREATE_NEW__" sx={{ fontStyle: 'italic', color: 'primary.main' }}>
                        + Neues Duftöl erstellen...
                      </MenuItem>
                    </Select>
                  </FormControl>
                </Grid>

                <Grid item xs={12} sm={6}>
                  <FormControl fullWidth>
                    <InputLabel>Seifenform</InputLabel>
                    <Select
                      name="seifenform"
                      value={formData.seifenform}
                      onChange={handleInputChange}
                      label="Seifenform"
                      required
                    >
                      {seifenformOptions.map(option => (
                        <MenuItem key={option} value={option}>{option}</MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Grid>

                <Grid item xs={12} sm={6}>
                  <FormControl fullWidth>
                    <InputLabel>Verpackung</InputLabel>
                    <Select
                      name="verpackung"
                      value={formData.verpackung}
                      onChange={handleInputChange}
                      label="Verpackung"
                      required
                    >
                      {verpackungOptions.map(option => (
                        <MenuItem key={option} value={option}>{option}</MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Grid>

                {/* Rohseifen-Konfiguration für Mix-Seifen */}
                <Grid item xs={12}>
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={formData.istMischung || false}
                        onChange={(e) => {
                          setFormData(prev => ({
                            ...prev,
                            istMischung: e.target.checked,
                            rohseifenKonfiguration: e.target.checked ? {
                              verwendeZweiRohseifen: true,
                              seife2: '',
                              gewichtVerteilung: {
                                seife1Prozent: 50,
                                seife2Prozent: 50
                              }
                            } : null
                          }));
                        }}
                        name="istMischung"
                      />
                    }
                    label="Dieses Produkt ist eine Mischung aus zwei Rohseifen"
                  />
                </Grid>

                {formData.istMischung && (
                  <>
                    <Grid item xs={12} sm={6}>
                      <FormControl fullWidth>
                        <InputLabel>Erste Rohseife</InputLabel>
                        <Select
                          name="seife"
                          value={formData.seife || ''}
                          onChange={handleInputChange}
                          label="Erste Rohseife"
                          required
                        >
                          {seifenOptions.map(option => (
                            <MenuItem key={option} value={option}>{option}</MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    </Grid>
                    
                    <Grid item xs={12} sm={6}>
                      <FormControl fullWidth>
                        <InputLabel>Zweite Rohseife</InputLabel>
                        <Select
                          name="rohseifenKonfiguration.seife2"
                          value={formData.rohseifenKonfiguration?.seife2 || ''}
                          onChange={handleInputChange}
                          label="Zweite Rohseife"
                          required
                        >
                          {seifenOptions
                            .filter(option => option !== formData.seife)
                            .map(option => (
                              <MenuItem key={option} value={option}>{option}</MenuItem>
                            ))}
                        </Select>
                      </FormControl>
                    </Grid>
                    
                    <Grid item xs={12} sm={6}>
                      <TextField
                        fullWidth
                        label={`${formData.seife || 'Seife 1'} (%)`}
                        name="rohseifenKonfiguration.gewichtVerteilung.seife1Prozent"
                        type="number"
                        value={formData.rohseifenKonfiguration?.gewichtVerteilung?.seife1Prozent || 50}
                        onChange={(e) => {
                          const value = parseFloat(e.target.value) || 0;
                          handleInputChange(e);
                          setFormData(prev => ({
                            ...prev,
                            rohseifenKonfiguration: {
                              ...prev.rohseifenKonfiguration,
                              gewichtVerteilung: {
                                ...prev.rohseifenKonfiguration?.gewichtVerteilung,
                                seife2Prozent: 100 - value
                              }
                            }
                          }));
                        }}
                        inputProps={{ min: 0, max: 100 }}
                        helperText={`${Math.round(formData.gramm * (formData.rohseifenKonfiguration?.gewichtVerteilung?.seife1Prozent || 50) / 100)}g`}
                      />
                    </Grid>
                    
                    <Grid item xs={12} sm={6}>
                      <TextField
                        fullWidth
                        label={`${formData.rohseifenKonfiguration?.seife2 || 'Seife 2'} (%)`}
                        name="rohseifenKonfiguration.gewichtVerteilung.seife2Prozent"
                        type="number"
                        value={formData.rohseifenKonfiguration?.gewichtVerteilung?.seife2Prozent || 50}
                        onChange={(e) => {
                          const value = parseFloat(e.target.value) || 0;
                          handleInputChange(e);
                          setFormData(prev => ({
                            ...prev,
                            rohseifenKonfiguration: {
                              ...prev.rohseifenKonfiguration,
                              gewichtVerteilung: {
                                ...prev.rohseifenKonfiguration?.gewichtVerteilung,
                                seife1Prozent: 100 - value
                              }
                            }
                          }));
                        }}
                        inputProps={{ min: 0, max: 100 }}
                        helperText={`${Math.round(formData.gramm * (formData.rohseifenKonfiguration?.gewichtVerteilung?.seife2Prozent || 50) / 100)}g`}
                      />
                    </Grid>
                  </>
                )}
              </>
            )}

            {/* Werkstück-spezifische Felder */}
            {formData.kategorie === 'werkstuck' && (
              <>
                <Grid item xs={12}>
                  <Typography variant="h6" sx={{ mt: 2, mb: 1, fontWeight: 'bold' }}>
                    Werkstück-Konfiguration
                  </Typography>
                </Grid>
                
                <Grid item xs={12} sm={6}>
                  <FormControl fullWidth>
                    <InputLabel>Gießform</InputLabel>
                    <Select
                      name="giessform"
                      value={formData.giessform}
                      onChange={handleInputChange}
                      label="Gießform"
                      required
                    >
                      {giessformOptions.map(option => (
                        <MenuItem 
                          key={option._id} 
                          value={option._id}
                          disabled={!option.verfuegbar}
                          sx={{
                            fontStyle: !option.verfuegbar ? 'italic' : 'normal',
                            color: !option.verfuegbar ? 'text.disabled' : 'text.primary'
                          }}
                        >
                          {option.inventarnummer} - {option.name} - {option.form}, {option.material}
                          {!option.verfuegbar && ' (nicht verfügbar)'}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Grid>

                <Grid item xs={12} sm={6}>
                  <FormControl fullWidth>
                    <InputLabel>Gießwerkstoff</InputLabel>
                    <Select
                      name="giesswerkstoff"
                      value={formData.giesswerkstoff}
                      onChange={handleInputChange}
                      label="Gießwerkstoff"
                      required
                    >
                      {giesswerkstoffOptions.map(option => (
                        <MenuItem 
                          key={option._id} 
                          value={option._id}
                          disabled={!option.verfuegbar}
                          sx={{
                            fontStyle: !option.verfuegbar ? 'italic' : 'normal',
                            color: !option.verfuegbar ? 'text.disabled' : 'text.primary'
                          }}
                        >
                          {option.bezeichnung} - {option.typ} ({option.konsistenz})
                          {!option.verfuegbar && ' (nicht verfügbar)'}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Grid>

                <Grid item xs={12}>
                  <Typography variant="subtitle1" sx={{ mt: 1, mb: 1 }}>
                    Abmessungen
                  </Typography>
                </Grid>
                
                <Grid item xs={12} sm={4}>
                  <TextField
                    fullWidth
                    label="Länge (cm)"
                    name="abmessungen.laenge"
                    type="number"
                    value={formData.abmessungen?.laenge || ''}
                    onChange={handleInputChange}
                    inputProps={{ min: 0, step: 0.1 }}
                  />
                </Grid>

                <Grid item xs={12} sm={4}>
                  <TextField
                    fullWidth
                    label="Breite (cm)"
                    name="abmessungen.breite"
                    type="number"
                    value={formData.abmessungen?.breite || ''}
                    onChange={handleInputChange}
                    inputProps={{ min: 0, step: 0.1 }}
                  />
                </Grid>

                <Grid item xs={12} sm={4}>
                  <TextField
                    fullWidth
                    label="Höhe (cm)"
                    name="abmessungen.hoehe"
                    type="number"
                    value={formData.abmessungen?.hoehe || ''}
                    onChange={handleInputChange}
                    inputProps={{ min: 0, step: 0.1 }}
                  />
                </Grid>

                <Grid item xs={12} sm={4}>
                  <TextField
                    fullWidth
                    label="Durchmesser (cm)"
                    name="abmessungen.durchmesser"
                    type="number"
                    value={formData.abmessungen?.durchmesser || ''}
                    onChange={handleInputChange}
                    inputProps={{ min: 0, step: 0.1 }}
                  />
                </Grid>
              </>
            )}

            {/* 3D-Druck-spezifische Felder */}
            {formData.kategorie === DRUCK3D && (
              <>
                <Grid item xs={12}>
                  <Typography variant="h6" sx={{ mt: 2, mb: 1, fontWeight: 'bold' }}>
                    3D-Druck-Details
                  </Typography>
                </Grid>

                <Grid item xs={12} sm={4}>
                  <FormControl fullWidth>
                    <InputLabel>Material</InputLabel>
                    <Select
                      name="druckDetails.material"
                      value={formData.druckDetails?.material || ''}
                      onChange={handleInputChange}
                      label="Material"
                    >
                      <MenuItem value="">– Bitte wählen –</MenuItem>
                      {DRUCK_MATERIALS.map((material) => (
                        <MenuItem key={material} value={material}>{material}</MenuItem>
                      ))}
                      {formData.druckDetails?.material && !DRUCK_MATERIALS.includes(formData.druckDetails.material) && (
                        <MenuItem value={formData.druckDetails.material}>{formData.druckDetails.material}</MenuItem>
                      )}
                    </Select>
                    <FormHelperText>Füllt Temperatur, Beschreibung, Pflege- und Warnhinweise passend vor</FormHelperText>
                  </FormControl>
                </Grid>

                <Grid item xs={12} sm={4}>
                  <TextField
                    fullWidth
                    label="Farbe"
                    name="druckDetails.farbe"
                    value={formData.druckDetails?.farbe || ''}
                    onChange={handleInputChange}
                    inputProps={{ maxLength: 100 }}
                    helperText="z. B. Schwarz, Silk Gold, mehrfarbig"
                  />
                </Grid>

                <Grid item xs={12} sm={4}>
                  <TextField
                    fullWidth
                    label="Schichthöhe (mm)"
                    name="druckDetails.schichthoehe"
                    type="number"
                    value={formData.druckDetails?.schichthoehe || ''}
                    onChange={handleInputChange}
                    inputProps={{ min: 0, step: 0.01 }}
                    helperText="Optional, z. B. 0,2"
                  />
                </Grid>

                <Grid item xs={12} sm={8}>
                  <TextField
                    fullWidth
                    label="Nachbearbeitung"
                    name="druckDetails.nachbearbeitung"
                    value={formData.druckDetails?.nachbearbeitung || ''}
                    onChange={handleInputChange}
                    inputProps={{ maxLength: 200 }}
                    helperText="z. B. Stützen entfernt, geschliffen, lackiert, unbehandelt"
                  />
                </Grid>

                <Grid item xs={12} sm={4}>
                  <TextField
                    fullWidth
                    label="Hitzebeständig bis (°C)"
                    name="druckDetails.temperaturbestaendigkeit"
                    type="number"
                    value={formData.druckDetails?.temperaturbestaendigkeit || ''}
                    onChange={handleInputChange}
                    inputProps={{ min: 0, step: 1 }}
                    helperText={
                      DRUCK_MATERIAL_PROFILES[formData.druckDetails?.material]?.temperatur
                        ? `Richtwert ${formData.druckDetails.material}: ca. ${DRUCK_MATERIAL_PROFILES[formData.druckDetails.material].temperatur} °C – bei Bedarf nach Datenblatt anpassen`
                        : 'Richtwert des Materials, bei Bedarf anpassen'
                    }
                  />
                </Grid>

                <Grid item xs={12}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={formData.druckDetails?.nichtFuerKinder !== false}
                        onChange={handleInputChange}
                        name="druckDetails.nichtFuerKinder"
                      />
                    }
                    label="Nicht für Kinder geeignet (setzt Zielgruppe und Warnhinweise: Kein Spielzeug, Kleinteile)"
                  />
                </Grid>

                <Grid item xs={12}>
                  <Typography variant="subtitle1" sx={{ mt: 1, mb: 1 }}>
                    Abmessungen
                  </Typography>
                </Grid>

                <Grid item xs={12} sm={4}>
                  <TextField
                    fullWidth
                    label="Länge (cm)"
                    name="abmessungen.laenge"
                    type="number"
                    value={formData.abmessungen?.laenge || ''}
                    onChange={handleInputChange}
                    inputProps={{ min: 0, step: 0.1 }}
                  />
                </Grid>

                <Grid item xs={12} sm={4}>
                  <TextField
                    fullWidth
                    label="Breite (cm)"
                    name="abmessungen.breite"
                    type="number"
                    value={formData.abmessungen?.breite || ''}
                    onChange={handleInputChange}
                    inputProps={{ min: 0, step: 0.1 }}
                  />
                </Grid>

                <Grid item xs={12} sm={4}>
                  <TextField
                    fullWidth
                    label="Höhe (cm)"
                    name="abmessungen.hoehe"
                    type="number"
                    value={formData.abmessungen?.hoehe || ''}
                    onChange={handleInputChange}
                    inputProps={{ min: 0, step: 0.1 }}
                  />
                </Grid>
              </>
            )}

            {/* Deko-Unikat-spezifische Felder */}
            {formData.kategorie === DEKO && (
              <>
                <Grid item xs={12}>
                  <Typography variant="h6" sx={{ mt: 2, mb: 1, fontWeight: 'bold' }}>
                    Deko-Details
                  </Typography>
                </Grid>

                <Grid item xs={12} sm={6}>
                  <TextField
                    fullWidth
                    label="Material"
                    name="dekoDetails.material"
                    value={formData.dekoDetails?.material || ''}
                    onChange={handleInputChange}
                    inputProps={{ maxLength: 100 }}
                    helperText="z. B. Holz (Kiefer), Treibholz, Holz & Glas"
                  />
                </Grid>

                <Grid item xs={12} sm={6}>
                  <TextField
                    fullWidth
                    label="Farbe / Oberfläche"
                    name="dekoDetails.farbe"
                    value={formData.dekoDetails?.farbe || ''}
                    onChange={handleInputChange}
                    inputProps={{ maxLength: 100 }}
                    helperText="z. B. Natur, weiß lasiert, geölt"
                  />
                </Grid>

                <Grid item xs={12}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={formData.dekoDetails?.mitBeleuchtung === true}
                        onChange={handleInputChange}
                        name="dekoDetails.mitBeleuchtung"
                      />
                    }
                    label="Mit batteriebetriebener Lichterkette (ergänzt die Batterie-Sicherheitshinweise)"
                  />
                </Grid>

                {formData.dekoDetails?.mitBeleuchtung && (
                  <>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        fullWidth
                        label="Beleuchtung"
                        name="dekoDetails.beleuchtung"
                        value={formData.dekoDetails?.beleuchtung || ''}
                        onChange={handleInputChange}
                        inputProps={{ maxLength: 200 }}
                        helperText="z. B. LED-Lichterkette, 20 LEDs, warmweiß, mit Timer"
                      />
                    </Grid>

                    <Grid item xs={12} sm={3}>
                      <TextField
                        fullWidth
                        label="Batterietyp"
                        name="dekoDetails.batterietyp"
                        value={formData.dekoDetails?.batterietyp || ''}
                        onChange={handleInputChange}
                        inputProps={{ maxLength: 100 }}
                        helperText="z. B. 2 × AA, CR2032"
                      />
                    </Grid>

                    <Grid item xs={12} sm={3}>
                      <FormControlLabel
                        control={
                          <Switch
                            checked={formData.dekoDetails?.batterienEnthalten === true}
                            onChange={handleInputChange}
                            name="dekoDetails.batterienEnthalten"
                          />
                        }
                        label="Batterien enthalten"
                        sx={{ mt: 1 }}
                      />
                    </Grid>
                  </>
                )}

                <Grid item xs={12}>
                  <Typography variant="subtitle1" sx={{ mt: 1, mb: 1 }}>
                    Abmessungen
                  </Typography>
                </Grid>

                {['laenge', 'breite', 'hoehe'].map((key) => (
                  <Grid item xs={12} sm={4} key={key}>
                    <TextField
                      fullWidth
                      label={`${{ laenge: 'Länge', breite: 'Breite', hoehe: 'Höhe' }[key]} (cm)`}
                      name={`abmessungen.${key}`}
                      type="number"
                      value={formData.abmessungen?.[key] || ''}
                      onChange={handleInputChange}
                      inputProps={{ min: 0, step: 0.1 }}
                    />
                  </Grid>
                ))}
              </>
            )}

            {/* Bild-spezifische Felder */}
            {formData.kategorie === BILDER && (
              <>
                <Grid item xs={12}>
                  <Typography variant="h6" sx={{ mt: 2, mb: 1, fontWeight: 'bold' }}>
                    Bild-Details
                  </Typography>
                </Grid>

                <Grid item xs={12} sm={4}>
                  <FormControl fullWidth>
                    <InputLabel>Art</InputLabel>
                    <Select name="bildDetails.bildart" value={formData.bildDetails?.bildart || 'original'} onChange={handleInputChange} label="Art">
                      <MenuItem value="original">Original (Unikat)</MenuItem>
                      <MenuItem value="druck">Druck / Reproduktion</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>

                <Grid item xs={12} sm={4}>
                  <TextField
                    fullWidth
                    label="Technik"
                    name="bildDetails.technik"
                    value={formData.bildDetails?.technik || ''}
                    onChange={handleInputChange}
                    inputProps={{ maxLength: 100 }}
                    helperText="z. B. Acryl, Aquarell, Mischtechnik, Fine-Art-Druck"
                  />
                </Grid>

                <Grid item xs={12} sm={4}>
                  <TextField
                    fullWidth
                    label="Malgrund / Material"
                    name="bildDetails.untergrund"
                    value={formData.bildDetails?.untergrund || ''}
                    onChange={handleInputChange}
                    inputProps={{ maxLength: 100 }}
                    helperText="z. B. Leinwand auf Keilrahmen, Aquarellpapier 300 g/m², Holz"
                  />
                </Grid>

                <Grid item xs={12} sm={formData.bildDetails?.bildart === 'druck' ? 6 : 8}>
                  <TextField
                    fullWidth
                    label="Motiv"
                    name="bildDetails.motiv"
                    value={formData.bildDetails?.motiv || ''}
                    onChange={handleInputChange}
                    inputProps={{ maxLength: 150 }}
                    helperText="z. B. Mohnfeld im Sommer, abstrakt in Blautönen"
                  />
                </Grid>

                {formData.bildDetails?.bildart === 'druck' && (
                  <Grid item xs={12} sm={2}>
                    <TextField
                      fullWidth
                      label="Auflage"
                      name="bildDetails.auflage"
                      value={formData.bildDetails?.auflage || ''}
                      onChange={handleInputChange}
                      inputProps={{ maxLength: 60 }}
                      helperText="z. B. 1/20, offen"
                    />
                  </Grid>
                )}

                <Grid item xs={12} sm={4}>
                  <TextField
                    fullWidth
                    label="Entstehungsjahr (optional)"
                    name="bildDetails.entstehungsjahr"
                    type="number"
                    value={formData.bildDetails?.entstehungsjahr || ''}
                    onChange={handleInputChange}
                    inputProps={{ min: 1900, max: 2100 }}
                  />
                </Grid>

                <Grid item xs={12} sm={4}>
                  <FormControlLabel
                    control={<Switch checked={formData.bildDetails?.signiert === true} onChange={handleInputChange} name="bildDetails.signiert" />}
                    label="Signiert"
                  />
                </Grid>

                <Grid item xs={12} sm={4}>
                  <FormControlLabel
                    control={<Switch checked={formData.bildDetails?.gerahmt === true} onChange={handleInputChange} name="bildDetails.gerahmt" />}
                    label="Gerahmt"
                  />
                </Grid>

                <Grid item xs={12} sm={4}>
                  <TextField
                    fullWidth
                    label="Aufhängung"
                    name="bildDetails.aufhaengung"
                    value={formData.bildDetails?.aufhaengung || ''}
                    onChange={handleInputChange}
                    inputProps={{ maxLength: 100 }}
                    helperText="z. B. Zackenaufhänger, Aufhängeschnur, zum Hinstellen"
                  />
                </Grid>

                {formData.bildDetails?.gerahmt && (
                  <>
                    <Grid item xs={12} sm={8}>
                      <TextField
                        fullWidth
                        label="Rahmen"
                        name="bildDetails.rahmen"
                        value={formData.bildDetails?.rahmen || ''}
                        onChange={handleInputChange}
                        inputProps={{ maxLength: 150 }}
                        helperText="z. B. Holzrahmen Eiche natur, 2 cm, mit Passepartout"
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <FormControlLabel
                        control={<Switch checked={formData.bildDetails?.mitGlas === true} onChange={handleInputChange} name="bildDetails.mitGlas" />}
                        label="Mit Glas (ergänzt den Glasbruch-Hinweis)"
                      />
                    </Grid>
                  </>
                )}

                <Grid item xs={12}>
                  <Typography variant="subtitle1" sx={{ mt: 1, mb: 1 }}>
                    Maße (inkl. Rahmen)
                  </Typography>
                </Grid>

                {[['breite', 'Breite'], ['hoehe', 'Höhe'], ['laenge', 'Tiefe (optional)']].map(([key, label]) => (
                  <Grid item xs={12} sm={4} key={key}>
                    <TextField
                      fullWidth
                      label={`${label} (cm)`}
                      name={`abmessungen.${key}`}
                      type="number"
                      value={formData.abmessungen?.[key] || ''}
                      onChange={handleInputChange}
                      inputProps={{ min: 0, step: 0.1 }}
                    />
                  </Grid>
                ))}

                <Grid item xs={12}>
                  <Alert severity={formData.bildDetails?.rechteBestaetigt ? 'success' : 'warning'} sx={{ mt: 1 }}>
                    <FormControlLabel
                      control={<Checkbox checked={formData.bildDetails?.rechteBestaetigt === true} onChange={handleInputChange} name="bildDetails.rechteBestaetigt" />}
                      label={BILD_RECHTE_TEXT}
                    />
                    <Typography variant="caption" display="block">
                      Pflicht, bevor das Bild aktiv geschaltet werden kann (Urheberrecht, Recht am eigenen Bild, Marken- und Figurenrechte).
                    </Typography>
                  </Alert>
                </Grid>
              </>
            )}

            {/* Gemeinsame Felder für alle Kategorien */}
            {formData.kategorie && (
              <>
                <Grid item xs={12}>
                  <Typography variant="h6" sx={{ mt: 2, mb: 1, fontWeight: 'bold' }}>
                    Allgemeine Einstellungen
                  </Typography>
                </Grid>
                
                <Grid item xs={12} sm={6}>
                  <TextField
                    fullWidth
                    label="Zusatz/Optional"
                    name="optional"
                    value={formData.optional}
                    onChange={handleInputChange}
                    helperText="Zusätzliche Informationen oder Besonderheiten"
                  />
                </Grid>

                <Grid item xs={12} sm={6}>
                  <TextField
                    fullWidth
                    label="Reihenfolge"
                    name="reihenfolge"
                    type="number"
                    value={formData.reihenfolge}
                    onChange={handleInputChange}
                    helperText="Position in der Produktliste"
                  />
                </Grid>

                <Grid item xs={12}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={formData.aktiv}
                        onChange={handleInputChange}
                        name="aktiv"
                      />
                    }
                    label="Produkt ist aktiv und sichtbar im Shop"
                  />
                </Grid>

                {/* Beschreibungsfelder für alle Kategorien */}
                <Grid item xs={12}>
                  <Typography variant="h6" sx={{ mt: 2, mb: 1, fontWeight: 'bold' }}>
                    Produktbeschreibung
                  </Typography>
                </Grid>
                
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    label="Kurzbeschreibung"
                    name="beschreibung.kurz"
                    value={formData.beschreibung.kurz}
                    onChange={handleInputChange}
                    multiline
                    rows={4}
                    helperText="Kurze Produktbeschreibung für Übersichten"
                  />
                </Grid>

                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    label="Lange Beschreibung"
                    name="beschreibung.lang"
                    value={formData.beschreibung.lang}
                    onChange={handleInputChange}
                    multiline
                    rows={10}
                    helperText="Detaillierte Produktbeschreibung"
                  />
                </Grid>

                {formData.kategorie === 'seife' && (
                  <Grid item xs={12}>
                    <TextField
                      fullWidth
                      label="Inhaltsstoffe"
                      name="beschreibung.inhaltsstoffe"
                      value={formData.beschreibung.inhaltsstoffe}
                      onChange={handleInputChange}
                      multiline
                      rows={4}
                      helperText="Liste der Inhaltsstoffe"
                    />
                  </Grid>
                )}

                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    label="Anwendung/Pflegehinweise"
                    name="beschreibung.anwendung"
                    value={formData.beschreibung.anwendung}
                    onChange={handleInputChange}
                    multiline
                    rows={4}
                    helperText={formData.kategorie === 'seife' ? 'Anwendungshinweise für die Seife' : 'Pflegehinweise für das Produkt'}
                  />
                </Grid>

                {/* ── Schmuck-spezifische Felder ─────────────────────────────── */}
                {formData.kategorie === 'schmuck' && (
                  <>
                    <Grid item xs={12}>
                      <Typography variant="h6" sx={{ mt: 2, mb: 1, fontWeight: 'bold' }}>
                        Schmuck-Details
                      </Typography>
                    </Grid>

                    <Grid item xs={12} sm={6}>
                      <FormControl fullWidth>
                        <InputLabel>Schmuck-Typ</InputLabel>
                        <Select
                          name="schmuckDetails.schmuckTyp"
                          value={formData.schmuckDetails?.schmuckTyp || ''}
                          onChange={handleInputChange}
                          label="Schmuck-Typ"
                        >
                          <MenuItem value="">– Bitte wählen –</MenuItem>
                          <MenuItem value="ring">Ring</MenuItem>
                          <MenuItem value="kette">Kette</MenuItem>
                          <MenuItem value="armband">Armband</MenuItem>
                          <MenuItem value="ohrring">Ohrringe</MenuItem>
                          <MenuItem value="anhaenger">Anhänger</MenuItem>
                          <MenuItem value="brosche">Brosche</MenuItem>
                          <MenuItem value="sonstiges">Sonstiges</MenuItem>
                        </Select>
                      </FormControl>
                    </Grid>

                    <Grid item xs={12} sm={6}>
                      <TextField
                        fullWidth
                        label="Material"
                        name="schmuckDetails.material"
                        value={formData.schmuckDetails?.material || ''}
                        onChange={handleInputChange}
                        helperText="z. B. 925 Sterling Silber, Edelstahl vergoldet"
                      />
                    </Grid>

                    <Grid item xs={12} sm={6}>
                      <TextField
                        fullWidth
                        label="Oberfläche / Veredelung"
                        name="schmuckDetails.oberflaeche"
                        value={formData.schmuckDetails?.oberflaeche || ''}
                        onChange={handleInputChange}
                        helperText="z. B. rhodiniert, vergoldet, poliert"
                      />
                    </Grid>

                    <Grid item xs={12} sm={6}>
                      <TextField
                        fullWidth
                        label="Steinbesatz"
                        name="schmuckDetails.steinbesatz"
                        value={formData.schmuckDetails?.steinbesatz || ''}
                        onChange={handleInputChange}
                        helperText="z. B. Zirkonia, Swarovski, ohne"
                      />
                    </Grid>

                    <Grid item xs={12} sm={4}>
                      <TextField
                        fullWidth
                        label="Ringgröße"
                        name="schmuckDetails.ringgroesse"
                        value={formData.schmuckDetails?.ringgroesse || ''}
                        onChange={handleInputChange}
                        helperText="z. B. 52, 54–58, XS/M/L"
                      />
                    </Grid>

                    <Grid item xs={12} sm={4}>
                      <TextField
                        fullWidth
                        label="Kettenlänge (cm)"
                        name="schmuckDetails.kettenlaenge"
                        type="number"
                        value={formData.schmuckDetails?.kettenlaenge || ''}
                        onChange={handleInputChange}
                        inputProps={{ min: 0, step: 0.5 }}
                        helperText="Länge in cm"
                      />
                    </Grid>

                    <Grid item xs={12} sm={4}>
                      <FormControlLabel
                        control={
                          <Switch
                            checked={formData.schmuckDetails?.nickelhaltig || false}
                            onChange={(e) => setFormData(prev => ({
                              ...prev,
                              schmuckDetails: {
                                ...prev.schmuckDetails,
                                nickelhaltig: e.target.checked
                              }
                            }))}
                          />
                        }
                        label="Kann Nickel enthalten"
                        sx={{ mt: 1 }}
                      />
                    </Grid>
                  </>
                )}

                {/* ── GPSR-Pflichtangaben ─────────────────────────────────────── */}
                <Grid item xs={12}>
                  <Typography variant="h6" sx={{ mt: 2, mb: 1, fontWeight: 'bold', color: 'warning.dark' }}>
                    Produktsicherheit (GPSR – EU 2023/988)
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                    Pflichtangaben für den Online-Verkauf. Werden auf der Produktseite angezeigt.
                  </Typography>
                </Grid>

                <Grid item xs={12} sm={6}>
                  <TextField
                    fullWidth
                    label="Bestimmungsgemäße Verwendung"
                    name="gpsr.verwendungszweck"
                    value={formData.gpsr?.verwendungszweck || ''}
                    onChange={handleInputChange}
                    helperText={
                      formData.kategorie === 'seife'
                        ? 'z. B. Kosmetisches Reinigungsprodukt zur äußerlichen Anwendung auf der Haut'
                        : formData.kategorie === 'schmuck'
                        ? 'z. B. Modeschmuck für Erwachsene, dekoratives Tragen am Körper'
                        : formData.kategorie === DRUCK3D
                        ? 'z. B. Dekorations- bzw. Gebrauchsgegenstand aus dem 3D-Druck für Erwachsene'
                        : formData.kategorie === DEKO
                        ? 'z. B. Handgefertigter Dekorationsartikel für den Innenbereich'
                        : formData.kategorie === BILDER
                        ? 'z. B. Bild zur Dekoration trockener Innenräume'
                        : 'z. B. Dekorationsartikel für Erwachsene'
                    }
                  />
                </Grid>

                <Grid item xs={12} sm={6}>
                  <FormControl fullWidth>
                    <InputLabel>Zielgruppe</InputLabel>
                    <Select
                      name="gpsr.zielgruppe"
                      value={formData.gpsr?.zielgruppe || ''}
                      onChange={handleInputChange}
                      label="Zielgruppe"
                    >
                      <MenuItem value="Nicht geeignet für Kinder unter 14 Jahren.">
                        Nicht geeignet für Kinder unter 14 Jahren
                      </MenuItem>
                      <MenuItem value="Nicht geeignet für Kinder unter 3 Jahren. Kleinteile – Erstickungsgefahr.">
                        Nicht geeignet für Kinder unter 3 Jahren (Kleinteile)
                      </MenuItem>
                      <MenuItem value="Geeignet für Erwachsene und Jugendliche ab 14 Jahren.">
                        Ab 14 Jahren (Jugendliche + Erwachsene)
                      </MenuItem>
                      <MenuItem value="Geeignet für Erwachsene ab 18 Jahren.">
                        Nur Erwachsene ab 18 Jahren
                      </MenuItem>
                      <MenuItem value="Geeignet für alle Altersgruppen.">
                        Alle Altersgruppen
                      </MenuItem>
                      <MenuItem value={BILD_ZIELGRUPPE}>
                        Dekorationsartikel für Erwachsene – kein Spielzeug
                      </MenuItem>
                      <MenuItem value="">
                        – Keine Angabe –
                      </MenuItem>
                    </Select>
                    <FormHelperText>Standard für Schmuck: „Nicht geeignet für Kinder unter 14 Jahren"</FormHelperText>
                  </FormControl>
                </Grid>

                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    label="Sicherheits- und Warnhinweise"
                    name="gpsr.warnhinweise"
                    value={formData.gpsr?.warnhinweise || ''}
                    onChange={handleInputChange}
                    multiline
                    rows={4}
                    helperText={
                      formData.kategorie === 'schmuck'
                        ? 'z. B. Kein Spielzeug. Kleinteile – Erstickungsgefahr. Nicht für Kinder unter 14 Jahren. Bei Hautreaktionen sofort ablegen.'
                        : formData.kategorie === DRUCK3D
                        ? 'z. B. Kein Spielzeug. Kleinteile – Erstickungsgefahr. Nicht lebensmittelecht. Nicht hohen Temperaturen aussetzen.'
                        : formData.kategorie === DEKO
                        ? 'Wird je nach Lichterkette automatisch ergänzt (Batterie-Hinweise); eigene Zeilen bleiben erhalten.'
                        : formData.kategorie === BILDER
                        ? 'Wird bei Rahmen mit Glas automatisch um den Glasbruch-Hinweis ergänzt; eigene Zeilen bleiben erhalten.'
                        : 'z. B. Nur zur äußerlichen Anwendung. Bei Kontakt mit Augen sofort mit Wasser spülen. Außerhalb der Reichweite von Kindern aufbewahren.'
                    }
                  />
                </Grid>

                <Grid item xs={12}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={formData.gpsr?.herstellerAbweichend || false}
                        onChange={(e) => setFormData(prev => ({
                          ...prev,
                          gpsr: {
                            ...prev.gpsr,
                            herstellerAbweichend: e.target.checked
                          }
                        }))}
                      />
                    }
                    label="Abweichender Hersteller / Inverkehrbringer (sonst werden Firmendaten verwendet)"
                  />
                </Grid>

                {formData.gpsr?.herstellerAbweichend && (
                  <>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        fullWidth
                        label="Hersteller Name"
                        name="gpsr.herstellerName"
                        value={formData.gpsr?.herstellerName || ''}
                        onChange={handleInputChange}
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        fullWidth
                        label="Hersteller Anschrift"
                        name="gpsr.herstellerAnschrift"
                        value={formData.gpsr?.herstellerAnschrift || ''}
                        onChange={handleInputChange}
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        fullWidth
                        label="Hersteller E-Mail"
                        name="gpsr.herstellerEmail"
                        type="email"
                        value={formData.gpsr?.herstellerEmail || ''}
                        onChange={handleInputChange}
                      />
                    </Grid>
                  </>
                )}
              </>
            )}
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCancel} color="secondary">
            Abbrechen
          </Button>
          <Button onClick={handleSubmit} color="primary" variant="contained">
            {editingItem ? 'Aktualisieren' : 'Erstellen'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* SumUp-Export: Kategorien wählen */}
      <Dialog open={sumupDialog.open} onClose={() => setSumupDialog((d) => ({ ...d, open: false }))} maxWidth="xs" fullWidth>
        <DialogTitle>SumUp-Export</DialogTitle>
        <DialogContent>
          <ToggleButtonGroup
            exclusive
            fullWidth
            size="small"
            value={sumupDialog.nurAenderungen ? 'aenderungen' : 'alle'}
            onChange={(e, wert) => wert && setSumupDialog((d) => ({ ...d, nurAenderungen: wert === 'aenderungen' }))}
            sx={{ mb: 2 }}
          >
            <ToggleButton value="aenderungen">Nur Änderungen</ToggleButton>
            <ToggleButton value="alle">Alle Produkte</ToggleButton>
          </ToggleButtonGroup>
          <Typography variant="subtitle2" sx={{ mb: 0.5 }}>Kategorien</Typography>
          {SUMUP_KATEGORIEN.map(({ id, label }) => {
            const info = sumupStatus?.proKategorie ? (sumupStatus.proKategorie[id] || { gesamt: 0, neu: 0, geaendert: 0 }) : null;
            const anzahl = info ? (sumupDialog.nurAenderungen ? info.neu + info.geaendert : info.gesamt) : null;
            return (
              <FormControlLabel
                key={id}
                sx={{ display: 'flex' }}
                control={<Checkbox checked={sumupKategorien.includes(id)} onChange={() => toggleSumupKategorie(id)} />}
                label={anzahl === null ? label : `${label} (${anzahl} ${sumupDialog.nurAenderungen ? 'neu/geändert' : 'Produkte'})`}
              />
            );
          })}
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
            Die Auswahl wird gemerkt. Nicht gewählte Kategorien bleiben als „geändert“ vorgemerkt.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSumupDialog((d) => ({ ...d, open: false }))}>Abbrechen</Button>
          <Button
            variant="contained"
            startIcon={<FileDownloadIcon />}
            disabled={!sumupKategorien.length || (sumupDialog.nurAenderungen && sumupStatus !== null && sumupChangeCount === 0)}
            onClick={() => { setSumupDialog((d) => ({ ...d, open: false })); downloadSumupCsv(sumupDialog.nurAenderungen); }}
          >
            CSV herunterladen
          </Button>
        </DialogActions>
      </Dialog>

      {/* WhatsApp-/Meta-Katalog-Feed */}
      <Dialog open={feedDialogOpen} onClose={() => { setFeedDialogOpen(false); setFeedCopied(false); }} maxWidth="sm" fullWidth>
        <DialogTitle>Produkte in WhatsApp Business anzeigen</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 2 }}>
            Dieser Link liefert immer alle <strong>aktiven</strong> Shop-Produkte mit Preis, Hauptbild und Bestand.
            Im Meta Commerce Manager einmalig als geplanten Datenfeed hinterlegen – danach übernimmt Meta neue,
            geänderte, deaktivierte und gelöschte Produkte bei jedem Abruf automatisch.
          </Typography>
          <TextField fullWidth label="Feed-Link" value={feedUrl} InputProps={{ readOnly: true }} sx={{ mb: 2 }} />
          <Typography variant="subtitle2">Einrichtung (einmalig)</Typography>
          <Typography component="ol" variant="body2" sx={{ pl: 2, mt: 0.5 }}>
            <li>Meta Commerce Manager öffnen und einen Katalog „E-Commerce“ anlegen.</li>
            <li>Artikel hinzufügen → Datenfeed → Geplanter Feed → diesen Link eintragen, Häufigkeit „stündlich“ oder „täglich“.</li>
            <li>Den Katalog im WhatsApp Business Manager bzw. in der WhatsApp-Business-App unter „Katalog“ mit deinem Konto verbinden.</li>
          </Typography>
          <Alert severity="info" sx={{ mt: 2 }}>
            Produkte ohne Preis oder ohne Hauptbild werden nicht übertragen, weil Meta sie ablehnt.
            Der Link funktioniert nur, wenn das Backend öffentlich erreichbar ist (Produktion, nicht localhost).
          </Alert>
        </DialogContent>
        <DialogActions>
          {feedCopied && <Typography variant="body2" color="success.main" sx={{ mr: 'auto', pl: 2 }}>Link kopiert</Typography>}
          <Button onClick={() => window.open(feedUrl, '_blank')}>Feed ansehen</Button>
          <Button variant="contained" onClick={copyFeedUrl}>Link kopieren</Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={showCreateAroma}
        onClose={() => setShowCreateAroma(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Neues Duftöl erstellen</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ mt: 1 }}>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Name des Duftöls"
                value={newAromaName}
                onChange={(e) => setNewAromaName(e.target.value)}
                placeholder="z.B. Lavendel-Bergamotte"
                required
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Beschreibung"
                value={newAromaDescription}
                onChange={(e) => setNewAromaDescription(e.target.value)}
                multiline
                rows={2}
                placeholder="Kurze Beschreibung des Duftes"
              />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowCreateAroma(false)} color="secondary">
            Abbrechen
          </Button>
          <Button 
            onClick={handleCreateNewAroma} 
            color="primary" 
            variant="contained"
            disabled={!newAromaName.trim()}
          >
            Duftöl erstellen
          </Button>
        </DialogActions>
      </Dialog>

      {/* Create New Seife Dialog */}
      <Dialog
        open={showCreateSeife}
        onClose={() => setShowCreateSeife(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Neue Rohseife erstellen</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ mt: 1 }}>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Name der Rohseife"
                value={newSeifeName}
                onChange={(e) => setNewSeifeName(e.target.value)}
                placeholder="z.B. Bio Olivenöl-Basis"
                required
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Beschreibung"
                value={newSeifeDescription}
                onChange={(e) => setNewSeifeDescription(e.target.value)}
                multiline
                rows={2}
                placeholder="Kurze Beschreibung der Seifenbasis"
              />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowCreateSeife(false)} color="secondary">
            Abbrechen
          </Button>
          <Button 
            onClick={handleCreateNewSeife} 
            color="primary" 
            variant="contained"
            disabled={!newSeifeName.trim()}
          >
            Rohseife erstellen
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog für erforderliche Dokumente */}
      <Dialog
        open={requiredDocumentsDialog.open}
        onClose={() => setRequiredDocumentsDialog({ open: false, category: null, docTypes: [] })}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle sx={{ pb: 1 }}>
          ✅ Produkt erfolgreich erstellt!
        </DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2" sx={{ mb: 2, color: 'text.secondary' }}>
            Bitte erstellen Sie für dieses Produkt folgende erforderliche Dokumente:
          </Typography>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            {requiredDocumentsDialog.docTypes.map((doc) => (
              <Box
                key={doc.key}
                sx={{
                  p: 1.5,
                  border: '1px solid #ddd',
                  borderRadius: 1,
                  backgroundColor: doc.required ? '#ffebee' : '#fff3e0'
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                  <Typography sx={{ fontSize: '1.2em', lineHeight: 1, mt: 0.5 }}>
                    {doc.required ? '🔴' : '🟡'}
                  </Typography>
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                      {doc.label}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {doc.required ? 'Pflichtdokument' : 'Optionales Dokument'}
                    </Typography>
                  </Box>
                </Box>
              </Box>
            ))}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button
            variant="outlined"
            onClick={() => setRequiredDocumentsDialog({ open: false, category: null, docTypes: [] })}
          >
            Später erstellen
          </Button>
          <Button
            variant="contained"
            onClick={() => {
              setRequiredDocumentsDialog({ open: false, category: null, docTypes: [] });
              // Diese ökrffnete die Admin-Dokumente Seite
              window.open('/admin-dokumente/blanko', '_blank');
            }}
          >
            Jetzt zu Dokumenten
          </Button>
        </DialogActions>
      </Dialog>

      {/* Gießformen Auswahl Dialog */}
      <Dialog 
        open={giessformenExportDialog} 
        onClose={handleCloseGiessformenDialog}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Gießformen für PDF-Export wählen</DialogTitle>
        <DialogContent sx={{ maxHeight: '60vh', overflowY: 'auto' }}>
          {loadingGiessformen ? (
            <Typography sx={{ p: 2 }}>Lade Gießformen...</Typography>
          ) : availableGiessformen.length === 0 ? (
            <Typography sx={{ p: 2 }}>Keine Gießformen gefunden</Typography>
          ) : (
            <>
              <Box sx={{ p: 1, borderBottom: '1px solid #ddd', mb: 1 }}>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={selectedGiessformIds.length === availableGiessformen.length}
                      indeterminate={selectedGiessformIds.length > 0 && selectedGiessformIds.length < availableGiessformen.length}
                      onChange={handleSelectAllGiessformen}
                    />
                  }
                  label={
                    selectedGiessformIds.length === availableGiessformen.length
                      ? 'Alle abwählen'
                      : 'Alle auswählen'
                  }
                />
              </Box>
              <List sx={{ p: 0 }}>
                {availableGiessformen.map((form) => (
                  <ListItem
                    key={form.id}
                    disablePadding
                    sx={{
                      '&:hover': { bgcolor: '#f5f5f5' },
                      borderBottom: '1px solid #eee'
                    }}
                  >
                    <ListItemButton
                      onClick={() => handleSelectGiessform(form.id)}
                      sx={{ py: 1 }}
                    >
                      <Checkbox
                        edge="start"
                        checked={selectedGiessformIds.includes(form.id)}
                        tabIndex={-1}
                        disableRipple
                      />
                      <ListItemText
                        primary={`${form.inventarnummer || 'N/A'}`}
                        secondary={form.name}
                        primaryTypographyProps={{ fontWeight: 'bold' }}
                      />
                    </ListItemButton>
                  </ListItem>
                ))}
              </List>
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCloseGiessformenDialog}>Abbrechen</Button>
          <Button 
            variant="contained"
            onClick={handleExportGiessformenPdf}
            disabled={selectedGiessformIds.length === 0}
          >
            PDF exportieren ({selectedGiessformIds.length} ausgewählt)
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default AdminPortfolio;