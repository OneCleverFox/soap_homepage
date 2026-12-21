import React, { useState, useEffect, useCallback } from 'react';
import { useAdminState } from '../hooks/useAdminState';
import { useAdminSearch } from '../hooks/useAdminSearch';
import toast from 'react-hot-toast';
import { getPlaceholderImage } from '../utils/imageUtils';
import LazyImage from '../components/LazyImage';
import {
  Container,
  Paper,
  Typography,
  Tabs,
  Tab,
  Box,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Chip,
  Alert,
  Button,
  TextField,
  InputAdornment,
  Card,
  CardContent,
  Stack,
  Tooltip,
  CircularProgress,
  useTheme,
  useMediaQuery,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  AppBar,
  Toolbar,
  Select,
  MenuItem,
  FormControl,
  InputLabel
} from '@mui/material';
import {
  Inventory as InventoryIcon,
  Search as SearchIcon,
  Clear as ClearIcon,
  CheckCircle as CheckCircleIcon,
  Cancel as CancelIcon,
  Visibility as VisibilityIcon,
  VisibilityOff as VisibilityOffIcon,
  Edit as EditIcon,
  History as HistoryIcon,
  Save as SaveIcon,
  Close as CloseIcon
} from '@mui/icons-material';

// Hilfsfunktion für Zahlenformatierung in Eingabefeldern
const formatNumberForInput = (value) => {
  const numValue = parseFloat(value) || 0;
  
  // Prüfe auf sehr große oder ungewöhnliche Zahlen
  if (numValue >= 1e10 || !isFinite(numValue) || isNaN(numValue)) {
    return '0'; // Setze auf 0 bei extremen Werten
  }
  
  // Für normale Zahlen, entferne führende Nullen und formatiere vernünftig
  return numValue.toString();
};

// Prüft ob ein Artikel unendlich verfügbar ist (wie Leitungswasser)
const isInfinitelyAvailable = (item) => {
  if (!item) return false;
  
  const name = (item.name || item.bezeichnung || '').toLowerCase();
  const infiniteItems = [
    'leitungswasser',
    'wasser',
    'tap water',
    'destilliertes wasser'
  ];
  
  return infiniteItems.some(infiniteItem => name.includes(infiniteItem));
};

// Formatiert Bestand für Anzeige (zeigt ∞ für unendliche Artikel)
const formatBestandDisplay = (item, bestand, currentTabKey) => {
  if (isInfinitelyAvailable(item)) {
    return '∞';
  }
  
  // Rohseifen, Duftöle, Verpackungen, Zusatzinhaltsstoffe nutzen aktuellVorrat
  if (currentTabKey === 'rohseifen' || currentTabKey === 'duftoele' || 
      currentTabKey === 'verpackungen' || currentTabKey === 'zusatzinhaltsstoffe') {
    // Zusatzinhaltsstoffe können bestand.menge haben
    if (currentTabKey === 'zusatzinhaltsstoffe' && typeof item.bestand === 'object') {
      return item.bestand.menge || 0;
    }
    return item.aktuellVorrat || 0;
  }
  
  // Gießwerkstoffe haben spezielle Felder
  if (currentTabKey === 'giesswerkstoff') {
    return item.aktuellerBestand || 0;
  }
  
  // Gießzusatzstoffe ebenfalls
  if (currentTabKey === 'giesszusatzstoffe') {
    return item.aktuellerBestand || 0;
  }
  
  // Fertigprodukte
  if (typeof bestand === 'object') {
    return bestand?.menge || 0;
  }
  
  return bestand || 0;
};

// 🖼️ Helper: Portfolio Hauptbild URL generieren
const getPortfolioImageUrl = (item) => {
  if (!item) return null;
  
  // Prüfe ob Bild vorhanden ist (verhindert 404-Requests)
  if (!item.hasHauptbild) return null;
  
  const API_BASE = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';
  return `${API_BASE}/portfolio/${item._id}/hauptbild`;
};

// Kategorien ohne Rezeptur/Rohstoffabzug: Der Bestand wird direkt gebucht.
const DIREKT_GEBUCHTE_KATEGORIEN = ['druck3d', 'deko', 'bilder', 'plotter', 'schmuck'];

const AdminLager = () => {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  
  // Standardisierte Admin-States
  const {
    loading, setLoading
  } = useAdminState(true);
  
  const [activeTab, setActiveTab] = useState(0);
  const [saving, setSaving] = useState(false);
  const [showInactiveItems, setShowInactiveItems] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState({ seifen: false, werkstucke: false, druck3d: false, deko: false, bilder: false, plotter: false, schmuck: false }); // Toggle für jede Kategorie
  
  // Dialog States
  const [inventurDialog, setInventurDialog] = useState(false);
  const [historyDialog, setHistoryDialog] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  
  // Form States
  const [inventurForm, setInventurForm] = useState({
    typ: '',
    artikelId: '',
    neuerBestand: '',
    notizen: '',
    aktuellerBestand: 0,
    einheit: '',
    produktDetails: {
      name: '',
      beschreibung: '',
      preis: 0,
      mindestbestand: 0,
      verfuegbar: true,
      zusatzinfo: {}
    }
  });
  
  const [historie, setHistorie] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  
  // Rohstoff-Info für Fertigprodukte
  const [rohstoffInfo, setRohstoffInfo] = useState(null);
  
  // Gießwerkstoff-Info für Werkstücke
  const [giesswerkstoffInfo, setGiesswerkstoffInfo] = useState(null);
  
  const [data, setData] = useState({
    fertigprodukte: [],
    rohseifen: [],
    duftoele: [],
    verpackungen: [],
    zusatzinhaltsstoffe: [],
    giessformen: [],
    giesswerkstoff: [],
    giesszusatzstoffe: []
  });
  
  // 🚀 PERFORMANCE: Cache für bereits geladene Tabs
  const [loadedTabs, setLoadedTabs] = useState(new Set());
  const loadingRef = React.useRef(new Set()); // Verhindere parallele Requests

  // ⚡ WICHTIG: useMemo verhindert Render-Schleife!
  const currentTabData = React.useMemo(() => {
    const tabNames = ['fertigprodukte', 'rohseifen', 'duftoele', 'verpackungen', 'zusatzinhaltsstoffe', 'giessformen', 'giesswerkstoff', 'giesszusatzstoffe'];
    const rawData = data[tabNames[activeTab]] || [];
    
    // Filter für aktive/inaktive Items anwenden
    let filteredData = rawData.filter(item => {
      const isActive = activeTab === 0 ? item.aktiv : item.verfuegbar;
      return showInactiveItems ? !isActive : isActive;
    });
    
    // Kategorie-Filter für Fertigprodukte (Tab 0) anwenden
    if (activeTab === 0 && (categoryFilter.seifen || categoryFilter.werkstucke || categoryFilter.druck3d || categoryFilter.deko || categoryFilter.bilder || categoryFilter.plotter || categoryFilter.schmuck)) {
      filteredData = filteredData.filter(item => (
        (categoryFilter.seifen && item.kategorie === 'seife') ||
        (categoryFilter.werkstucke && item.kategorie === 'werkstuck') ||
        (categoryFilter.druck3d && item.kategorie === 'druck3d') ||
        (categoryFilter.deko && item.kategorie === 'deko') ||
        (categoryFilter.bilder && item.kategorie === 'bilder') ||
        (categoryFilter.plotter && item.kategorie === 'plotter') ||
        (categoryFilter.schmuck && item.kategorie === 'schmuck')
      ));
    }
    
    // Sortierung für Gießformen: nach Inventarnummer absteigend
    if (activeTab === 5) { // Tab 5 = giessformen
      filteredData = [...filteredData].sort((a, b) => {
        const invA = a.inventarnummer || '';
        const invB = b.inventarnummer || '';
        return invB.localeCompare(invA, undefined, { numeric: true, sensitivity: 'base' });
      });
    }
    
    return filteredData;
  }, [data, activeTab, showInactiveItems, categoryFilter]);

  const {
    searchTerm,
    setSearchTerm
  } = useAdminSearch(currentTabData, ['name', 'bezeichnung', 'beschreibung']);

  const API_BASE = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';

  // Auth-Header für API-Aufrufe
  const getAuthHeaders = () => ({
    'Authorization': `Bearer ${localStorage.getItem('token')}`,
    'Content-Type': 'application/json'
  });

  // Rate-limited API call function
  const makeAPICall = useCallback(async (url, retries = 3, delay = 1000) => {
    for (let i = 0; i < retries; i++) {
      try {
        const response = await fetch(`${API_BASE}${url}`, {
          headers: getAuthHeaders()
        });
        
        if (response.status === 429) {
          // Rate limited - wait and retry
          console.warn(`Rate limited (429) for ${url}, retrying in ${delay}ms...`);
          await new Promise(resolve => setTimeout(resolve, delay * (i + 1)));
          continue;
        }
        
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        
        return await response.json();
      } catch (error) {
        console.warn(`Attempt ${i + 1} failed for ${url}:`, error.message);
        if (i === retries - 1) throw error;
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }, [API_BASE]);

  // Alle Daten sequenziell laden (verhindert Rate Limiting)
  const loadAllData = useCallback(async () => {
    try {
      setLoading(true);
      
      const endpoints = [
        { key: 'fertigprodukte', url: '/portfolio?includeUnavailable=true' },
        { key: 'rohseifen', url: '/rohseife?includeUnavailable=true' },
        { key: 'duftoele', url: '/duftoele?includeUnavailable=true' },
        { key: 'verpackungen', url: '/verpackungen?includeUnavailable=true' },
        { key: 'zusatzinhaltsstoffe', url: '/zusatzinhaltsstoffe?includeUnavailable=true' },
        { key: 'giessformen', url: '/admin/rohstoffe/giessformen' },
        { key: 'giesswerkstoff', url: '/admin/rohstoffe/giesswerkstoff' },
        { key: 'giesszusatzstoffe', url: '/lager/admin/rohstoffe/giesszusatzstoffe' }
      ];

      const newData = {};
      
      // Sequenziell laden mit kleinen Delays
      for (const endpoint of endpoints) {
        try {
          console.log(`🔄 Lade ${endpoint.key}...`);
          const result = await makeAPICall(endpoint.url);
          
          if (result && result.success) {
            newData[endpoint.key] = result.data || [];
            // Debug-Log für Fertigprodukte
            if (endpoint.key === 'fertigprodukte') {
              const total = result.data?.length || 0;
              const active = result.data?.filter(item => item.aktiv).length || 0;
              const inactive = total - active;
              console.log(`🧼 Fertigprodukte geladen: ${total} total (${active} aktiv, ${inactive} inaktiv)`);
            }
          } else {
            console.error(`Fehler beim Laden von ${endpoint.key}:`, result?.message || 'Unbekannter Fehler');
            newData[endpoint.key] = [];
          }
          
          // Kurze Pause zwischen Requests
          await new Promise(resolve => setTimeout(resolve, 250));
        } catch (error) {
          console.error(`Fehler beim Laden von ${endpoint.key}:`, error.message);
          newData[endpoint.key] = [];
        }
      }

      setData(newData);
      console.log('✅ Alle Lagerdaten geladen:', newData);
    } catch (error) {
      console.error('Fehler beim Laden der Lagerdaten:', error);
    } finally {
      setLoading(false);
    }
  }, [makeAPICall, setLoading]);

  // 🚀 PERFORMANCE: Lazy Loading - Lade nur den aktiven Tab
  const loadTabData = useCallback(async (tabIndex) => {
    const tabKeys = ['fertigprodukte', 'rohseifen', 'duftoele', 'verpackungen', 'zusatzinhaltsstoffe', 'giessformen', 'giesswerkstoff', 'giesszusatzstoffe'];
    const tabKey = tabKeys[tabIndex];
    
    // Skip wenn bereits geladen
    if (loadedTabs.has(tabIndex)) {
      console.log(`📦 Tab ${tabIndex} (${tabKey}) bereits im Cache`);
      return;
    }
    
    // Skip wenn gerade lädt (verhindere Doppel-Requests)
    if (loadingRef.current.has(tabIndex)) {
      console.log(`⏳ Tab ${tabIndex} (${tabKey}) lädt bereits...`);
      return;
    }
    
    const endpoints = {
      fertigprodukte: '/portfolio?includeUnavailable=true',
      rohseifen: '/rohseife?includeUnavailable=true',
      duftoele: '/duftoele?includeUnavailable=true',
      verpackungen: '/verpackungen?includeUnavailable=true',
      zusatzinhaltsstoffe: '/zusatzinhaltsstoffe?includeUnavailable=true',
      giessformen: '/admin/rohstoffe/giessformen',
      giesswerkstoff: '/admin/rohstoffe/giesswerkstoff',
      giesszusatzstoffe: '/lager/admin/rohstoffe/giesszusatzstoffe'
    };
    
    // ⏱️ PERFORMANCE TIMING START
    const startTime = performance.now();
    console.log(`⏱️ [${tabKey}] Start loading...`);
    
    // Markiere als ladend
    loadingRef.current.add(tabIndex);
    
    try {
      const result = await makeAPICall(endpoints[tabKey]);
      
      const apiTime = performance.now() - startTime;
      console.log(`⏱️ [${tabKey}] API call completed in ${apiTime.toFixed(2)}ms`);
      
      // ⚡ IMMER Daten setzen, auch wenn leer
      const newData = (result && result.success) ? (result.data || []) : [];
      
      setData(prev => ({
        ...prev,
        [tabKey]: newData
      }));
      
      // Markiere Tab als geladen
      setLoadedTabs(prev => new Set([...prev, tabIndex]));
      
      // ⚡ WICHTIG: Setze loading auf false beim ersten erfolgreichen Load
      if (loading) {
        setLoading(false);
      }
      
      const totalTime = performance.now() - startTime;
      const itemCount = newData.length;
      
      if (tabKey === 'fertigprodukte') {
        const active = newData.filter(item => item.aktiv).length;
        console.log(`✅ [${tabKey}] DONE in ${totalTime.toFixed(2)}ms - ${itemCount} total (${active} aktiv)`);
      } else {
        console.log(`✅ [${tabKey}] DONE in ${totalTime.toFixed(2)}ms - ${itemCount} items`);
      }
    } catch (error) {
      const errorTime = performance.now() - startTime;
      console.error(`❌ [${tabKey}] ERROR after ${errorTime.toFixed(2)}ms:`, error);
      toast.error(`Fehler beim Laden: ${error.message}`);
    } finally {
      // Entferne Loading-Flag
      loadingRef.current.delete(tabIndex);
      
      const finalTime = performance.now() - startTime;
      console.log(`⏱️ [${tabKey}] Total time (with state update): ${finalTime.toFixed(2)}ms`);
    }
  }, [makeAPICall, loadedTabs, loading, setLoading]);
  
  // Initial: Lade nur den ersten Tab
  useEffect(() => {
    let isMounted = true;
    let hasLoaded = false; // Verhindere Strict Mode Doppel-Render
    
    const initLoad = async () => {
      if (isMounted && !hasLoaded) {
        hasLoaded = true;
        const pageStartTime = performance.now();
        console.log('🚀 ========== PAGE LOAD START ==========');
        
        await loadTabData(0);
        
        const pageEndTime = performance.now();
        console.log(`🏁 ========== PAGE READY in ${(pageEndTime - pageStartTime).toFixed(2)}ms ==========`);
      }
    };
    
    initLoad();
    
    return () => {
      isMounted = false;
    };
  }, []); // Leere Dependencies - nur beim Mount
  
  // Lade Tab-Daten wenn Tab gewechselt wird
  useEffect(() => {
    const tabSwitchStart = performance.now();
    
    const loadTab = async () => {
      console.log(`🔄 Tab switch to index ${activeTab}`);
      await loadTabData(activeTab);
      const tabSwitchEnd = performance.now();
      console.log(`⚡ Tab switch completed in ${(tabSwitchEnd - tabSwitchStart).toFixed(2)}ms`);
    };
    
    loadTab();
  }, [activeTab, loadTabData]);

  // 🎯 Moderne React-Reaktivität: Nur bei Tab-Fokus und Visibility-Änderungen
  const subscribeToUpdates = useCallback(() => {
    // Browser-Tab-Fokus: Aktualisiere Daten nur bei sehr langer Inaktivität (30 Minuten)
    let lastFocusTime = Date.now();
    
    const handleFocus = () => {
      const now = Date.now();
      const thirtyMinutes = 30 * 60 * 1000;
      
      if (now - lastFocusTime > thirtyMinutes) {
        console.log('⏰ Längere Inaktivität erkannt, aktualisiere aktuellen Tab...');
        // Cache für aktuellen Tab invalidieren
        setLoadedTabs(prev => {
          const newSet = new Set(prev);
          newSet.delete(activeTab);
          return newSet;
        });
        loadTabData(activeTab);
      }
      lastFocusTime = now;
    };

    const handleBlur = () => {
      lastFocusTime = Date.now();
    };

    // Visibility API: Nur bei sehr langer Abwesenheit aktualisieren
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        const timeSinceLastFocus = Date.now() - lastFocusTime;
        const THIRTY_MINUTES = 30 * 60 * 1000;
        
        if (timeSinceLastFocus > THIRTY_MINUTES) {
          console.log('🎯 Seite sehr lange nicht sichtbar (30+ min): Aktualisiere aktuellen Tab...');
          setLoadedTabs(prev => {
            const newSet = new Set(prev);
            newSet.delete(activeTab);
            return newSet;
          });
          loadTabData(activeTab);
        }
        lastFocusTime = Date.now();
      }
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [loadTabData, activeTab]);

  useEffect(() => {
    const cleanup = subscribeToUpdates();
    return cleanup;
  }, [subscribeToUpdates]);
  
  // Reset kategorie filter wenn Tab gewechselt wird
  useEffect(() => {
    if (activeTab !== 0) {
      setCategoryFilter({ seifen: false, werkstucke: false, druck3d: false, deko: false, bilder: false, plotter: false, schmuck: false });
    }
  }, [activeTab]);

  // 🔄 Event-basierte Reaktivität: State-Änderungen triggern Updates
  const updateSingleProductType = useCallback((produktTyp, artikelId, newData) => {
    setData(prevData => {
      const typeKey = produktTyp === 'fertigprodukt' ? 'fertigprodukte' : 
                     produktTyp === 'rohseife' ? 'rohseifen' :
                     produktTyp === 'duftoele' ? 'duftoele' : 'verpackungen';
      
      if (!prevData[typeKey]) return prevData;
      
      return {
        ...prevData,
        [typeKey]: prevData[typeKey].map(item => 
          item._id === artikelId ? { ...item, ...newData } : item
        )
      };
    });
  }, []);

  // Nur Rohstoff-Daten aktualisieren (optimiert)
  const refreshRohstoffData = useCallback(async () => {
    try {
      console.log('🔄 Aktualisiere nur Rohstoff-Daten...');
      
      const [rohseifeResponse, duftoeleResponse, verpackungenResponse] = await Promise.all([
        makeAPICall('/rohseife?includeUnavailable=true'),
        makeAPICall('/duftoele?includeUnavailable=true'), 
        makeAPICall('/verpackungen?includeUnavailable=true')
      ]);

      setData(prevData => ({
        ...prevData,
        rohseifen: rohseifeResponse?.data || prevData.rohseifen,
        duftoele: duftoeleResponse?.data || prevData.duftoele,
        verpackungen: verpackungenResponse?.data || prevData.verpackungen
      }));
      
      console.log('✅ Rohstoff-Daten reaktiv aktualisiert');
      
    } catch (error) {
      console.error('Fehler beim Aktualisieren der Rohstoff-Daten:', error);
    }
  }, [makeAPICall]);

  // Nur Gießwerkstoff-Daten aktualisieren (optimiert)
  const refreshGiesswerkstoffData = useCallback(async () => {
    try {
      console.log('🎨 Aktualisiere nur Gießwerkstoff-Daten...');
      
      const giesswerkstoffResponse = await makeAPICall('/admin/rohstoffe/giesswerkstoff');

      setData(prevData => ({
        ...prevData,
        giesswerkstoff: giesswerkstoffResponse?.data || prevData.giesswerkstoff
      }));
      
      console.log('✅ Gießwerkstoff-Daten reaktiv aktualisiert');
      
    } catch (error) {
      console.error('Fehler beim Aktualisieren der Gießwerkstoff-Daten:', error);
    }
  }, [makeAPICall]);

  // Rohstoff-Informationen für Fertigprodukt laden
  const loadRohstoffInfo = useCallback(async (produktId) => {
    try {
      // Debug: API-URL prüfen
      if (process.env.NODE_ENV === 'development') {
        console.log('🔍 Debug - API_BASE:', API_BASE);
        console.log('🔍 Debug - Full URL:', `${API_BASE}/lager/fertigprodukt-rohstoffe/${produktId}`);
      }
      
      const response = await fetch(`${API_BASE}/lager/fertigprodukt-rohstoffe/${produktId}`, {
        headers: getAuthHeaders()
      });
      
      if (process.env.NODE_ENV === 'development') {
        console.log('🔍 Debug - Response Status:', response.status);
      }
      
      if (response.ok) {
        const result = await response.json();
        if (result.success) {
          setRohstoffInfo(result.data);
          console.log('✅ Rohstoff-Info geladen:', result.data);
        } else {
          console.error('Fehler beim Laden der Rohstoff-Info:', result.message);
          setRohstoffInfo(null);
        }
      } else {
        console.error('API-Fehler beim Laden der Rohstoff-Info:', response.status);
        const errorText = await response.text();
        console.error('Response Text:', errorText);
        setRohstoffInfo(null);
      }
    } catch (error) {
      console.error('Fehler beim Laden der Rohstoff-Info:', error);
      setRohstoffInfo(null);
    }
  }, [API_BASE]);

  // Gießwerkstoff-Informationen für Werkstück laden
  const loadGiesswerkstoffInfo = useCallback(async (produktId) => {
    try {
      if (process.env.NODE_ENV === 'development') {
        console.log('🎨 Debug - Loading Gießwerkstoff Info for:', produktId);
      }
      
      const response = await fetch(`${API_BASE}/lager/werkstuck-giesswerkstoff/${produktId}`, {
        headers: getAuthHeaders()
      });
      
      if (response.ok) {
        const result = await response.json();
        if (result.success) {
          setGiesswerkstoffInfo(result.data);
          console.log('✅ Gießwerkstoff-Info geladen:', result.data);
        } else {
          console.error('Fehler beim Laden der Gießwerkstoff-Info:', result.message);
          setGiesswerkstoffInfo(null);
        }
      } else {
        console.error('API-Fehler beim Laden der Gießwerkstoff-Info:', response.status);
        setGiesswerkstoffInfo(null);
      }
    } catch (error) {
      console.error('Fehler beim Laden der Gießwerkstoff-Info:', error);
      setGiesswerkstoffInfo(null);
    }
  }, [API_BASE]);

  // Inventur-Dialog öffnen
  const openInventurDialog = (item, typ) => {
    console.log('📋 Inventur für:', item);
    console.log('🔍 Debug - Item Eigenschaften:', {
      verfuegbareMenge: item.verfuegbareMenge,
      aktuellVorrat: item.aktuellVorrat,
      menge: item.menge,
      bestand: item.bestand,
      alle_eigenschaften: Object.keys(item)
    });
    setSelectedItem(item);
    
    // Ermittle die richtige Maßeinheit basierend auf dem Produkttyp
    let einheit = '';
    let aktuellerBestand = 0;
    
    switch (typ) {
      case 'fertigprodukte':
        einheit = 'Stück';
        // Bestand kann ein Objekt oder Zahl sein
        if (typeof item.bestand === 'object') {
          aktuellerBestand = item.bestand?.menge || item.verfuegbareMenge || 0;
        } else {
          aktuellerBestand = item.verfuegbareMenge || item.bestand || 0;
        }
        break;
      case 'rohseifen':
        einheit = 'g (Gramm)';
        aktuellerBestand = item.aktuellVorrat || 0;
        break;
      case 'duftoele':
        einheit = 'ml (Milliliter)';
        aktuellerBestand = item.aktuellVorrat || 0;
        break;
      case 'verpackungen':
        einheit = 'Stück';
        aktuellerBestand = item.aktuellVorrat || 0;
        break;
      case 'zusatzinhaltsstoffe':
        einheit = 'g (Gramm)';
        if (item.bestand && typeof item.bestand === 'object') {
          aktuellerBestand = item.bestand.menge || 0;
        } else {
          aktuellerBestand = item.aktuellVorrat || 0;
        }
        break;
      case 'giessformen':
        einheit = 'Stück';
        aktuellerBestand = item.anzahl || 1; // Gießformen sind meist einzelne Items
        break;
      case 'giesswerkstoff':
        einheit = item.einheit || 'g';
        aktuellerBestand = item.aktuellerBestand || 0;
        break;
      case 'giesszusatzstoffe':
        einheit = item.einheit || 'ml';
        aktuellerBestand = item.aktuellerBestand || 0;
        break;
      default:
        einheit = 'Einheiten';
        aktuellerBestand = item.verfuegbareMenge || item.aktuellVorrat || 0;
    }
    
    // Typ-Mapping für Backend-Kompatibilität
    let backendTyp;
    switch (typ) {
      case 'fertigprodukte':
        backendTyp = 'fertigprodukt';
        break;
      case 'rohseifen':
        backendTyp = 'rohseife';
        break;
      case 'duftoele':
        backendTyp = 'duftoele';
        break;
      case 'verpackungen':
        backendTyp = 'verpackungen';
        break;
      case 'zusatzinhaltsstoffe':
        backendTyp = 'zusatzinhaltsstoff';
        break;
      case 'giessformen':
        backendTyp = 'giessform';
        break;
      case 'giesswerkstoff':
        backendTyp = 'giesswerkstoff';
        break;
      case 'giesszusatzstoffe':
        backendTyp = 'giesszusatzstoff';
        break;
      default:
        backendTyp = typ;
    }

    setInventurForm({
      typ: backendTyp,
      artikelId: item._id,
      neuerBestand: formatNumberForInput(aktuellerBestand),
      notizen: '',
      aktuellerBestand: aktuellerBestand,
      einheit: einheit,
      produktDetails: {
        name: item.name || item.bezeichnung,
        beschreibung: item.beschreibung || item.aroma || item.seife || '',
        preis: item.preis || item.preis_pro_kg || item.preis_pro_ml || item.preis_pro_stueck || 0,
        mindestbestand: item.mindestbestand || 0,
        verfuegbar: item.aktiv !== undefined ? item.aktiv : item.verfuegbar,
        kategorie: item.kategorie || '', // 🎯 KRITISCH: Kategorie für Werkstück-Erkennung
        zusatzinfo: getZusatzinfo(item, typ)
      }
    });
    
    // Bei Fertigprodukten: Rohstoff-Informationen laden
    if (backendTyp === 'fertigprodukt') {
      if (DIREKT_GEBUCHTE_KATEGORIEN.includes(item.kategorie)) {
        // 3D-Druck, Deko und Schmuck: keine Seifen-Rezeptur, Bestand wird direkt gebucht
        setRohstoffInfo(null);
        setGiesswerkstoffInfo(null);
      } else if (item.kategorie === 'werkstuck') {
        // Bei Werkstücken: Gießwerkstoff-Informationen laden
        loadGiesswerkstoffInfo(item._id);
        setRohstoffInfo(null);
      } else {
        // Bei regulären Fertigprodukten: Rohstoff-Informationen laden
        loadRohstoffInfo(item._id);
        setGiesswerkstoffInfo(null);
      }
    } else {
      setRohstoffInfo(null);
      setGiesswerkstoffInfo(null);
    }
    
    setInventurDialog(true);
  };

  // Hilfsfunktion für zusätzliche Produktinformationen
  const getZusatzinfo = (item, typ) => {
    switch (typ) {
      case 'fertigprodukte':
        return {
          seife: item.seife || '',
          aroma: item.aroma || '',
          gramm: item.gramm || '',
          reihenfolge: item.reihenfolge || ''
        };
      case 'rohseifen':
      case 'duftoele':
      case 'verpackungen':
        return {
          kategorie: item.kategorie || '',
          lieferant: item.lieferant || '',
          chargenNr: item.chargenNr || ''
        };
      case 'zusatzinhaltsstoffe':
        return {
          typ: item.typ || '',
          lieferant: item.lieferant || '',
          artikelNummer: item.artikelNummer || '',
          dosierungHinweise: item.dosierung?.hinweise || ''
        };
      case 'giessformen':
        return {
          inventarnummer: item.inventarnummer || '',
          form: item.form || '',
          material: item.material || '',
          volumenMl: item.volumenMl || '',
          zustand: item.zustand || ''
        };
      case 'giesswerkstoff':
        return {
          typ: item.typ || '',
          kategorie: item.kategorie || '',
          konsistenz: item.konsistenz || '',
          lieferant: item.lieferant || '',
          artikelnummer: item.artikelnummer || ''
        };
      case 'giesszusatzstoffe':
        return {
          typ: item.typ || '',
          kategorie: item.kategorie || '',
          lieferant: item.lieferant || '',
          artikelnummer: item.artikelnummer || '',
          beschreibung: item.beschreibung || ''
        };
      default:
        return {};
    }
  };

  // 🚨 Rohstoff-Validierung für Fertigprodukte und Gießwerkstoff-Validierung für Werkstücke
  const validateRohstoffVerfuegbarkeit = () => {
    if (inventurForm.typ !== 'fertigprodukt') {
      return { isValid: true, errors: [] };
    }
    
    // Fertigprodukt-Seife: Rohstoff-Validierung
    if (rohstoffInfo && inventurForm.produktDetails?.kategorie !== 'werkstuck') {
      const neueAnzahl = parseFloat(inventurForm.neuerBestand) || 0;
      const buchungsAnzahl = neueAnzahl - inventurForm.aktuellerBestand;
      
      // Bei negativen oder null Buchungen ist alles ok
      if (buchungsAnzahl <= 0) {
        return { isValid: true, errors: [] };
      }
      
      const errors = [];
      
      for (const rohstoff of rohstoffInfo.rohstoffe) {
        const benoetigt = rohstoff.proStueck * buchungsAnzahl;
        
        // Prüfung auf unbegrenzte Materialien (Wasser, etc.)
        const istUnbegrenzt = rohstoff.unbegrenzterVorrat === true || 
                             rohstoff.name?.toLowerCase().includes('wasser') ||
                             rohstoff.name?.toLowerCase().includes('leitungswasser');
        
        if (!istUnbegrenzt && rohstoff.verfuegbar < benoetigt) {
          errors.push({
            name: rohstoff.name,
            benoetigt: benoetigt,
            verfuegbar: rohstoff.verfuegbar,
            einheit: rohstoff.einheit,
            fehlend: benoetigt - rohstoff.verfuegbar
          });
        }
      }
      
      return { 
        isValid: errors.length === 0, 
        errors: errors 
      };
    }
    
    // Werkstück: Gießwerkstoff-Validierung
    if (giesswerkstoffInfo && inventurForm.produktDetails?.kategorie === 'werkstuck') {
      const neueAnzahl = parseFloat(inventurForm.neuerBestand) || 0;
      const buchungsAnzahl = neueAnzahl - inventurForm.aktuellerBestand;
      
      // Bei negativen oder null Buchungen ist alles ok
      if (buchungsAnzahl <= 0) {
        return { isValid: true, errors: [] };
      }
      
      const errors = [];
      
      for (const giesswerkstoff of giesswerkstoffInfo.giesswerkstoff) {
        const benoetigt = giesswerkstoff.proStueck * buchungsAnzahl;
        
        // Prüfung auf unbegrenzte Materialien (Wasser, etc.)
        const istUnbegrenzt = giesswerkstoff.unbegrenzterVorrat === true || 
                             giesswerkstoff.name?.toLowerCase().includes('wasser') ||
                             giesswerkstoff.name?.toLowerCase().includes('leitungswasser');
        
        if (!istUnbegrenzt && giesswerkstoff.verfuegbar < benoetigt) {
          errors.push({
            name: giesswerkstoff.name,
            benoetigt: benoetigt,
            verfuegbar: giesswerkstoff.verfuegbar,
            einheit: giesswerkstoff.einheit,
            fehlend: benoetigt - giesswerkstoff.verfuegbar
          });
        }
      }
      
      return { 
        isValid: errors.length === 0, 
        errors: errors 
      };
    }
    
    return { isValid: true, errors: [] };

  };

  // Historie-Dialog öffnen
  const openHistoryDialog = async (item) => {
    setSelectedItem(item);
    setHistoryLoading(true);
    setHistoryDialog(true);
    
    try {
      const response = await fetch(`${API_BASE}/lager/bewegungen/${item._id}`, {
        headers: getAuthHeaders()
      });
      
      if (response.ok) {
        const result = await response.json();
        setHistorie(result.data || []);
      } else {
        console.error('Fehler beim Laden der Historie');
        setHistorie([]);
      }
    } catch (error) {
      console.error('Fehler beim Laden der Historie:', error);
      setHistorie([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  // Inventur speichern mit Rohstoff-Validierung
  const saveInventur = async () => {
    if (saving) return; // Verhindere Doppel-Speichern
    
    try {
      setSaving(true);
      
      // 🚨 WICHTIG: Bei Fertigprodukten/Werkstücken erst Verfügbarkeit prüfen
      if (inventurForm.typ === 'fertigprodukt') {
        const neueAnzahl = parseFloat(inventurForm.neuerBestand);
        const buchungsAnzahl = neueAnzahl - inventurForm.aktuellerBestand;
        
        // Nur bei positiven Buchungen prüfen
        if (buchungsAnzahl > 0) {
          
          // Werkstück: Gießwerkstoff-Verfügbarkeit prüfen
          if (inventurForm.produktDetails?.kategorie === 'werkstuck' && giesswerkstoffInfo) {
            const giesswerkstoffMangel = [];
            
            for (const giesswerkstoff of giesswerkstoffInfo.giesswerkstoff) {
              const benoetigt = giesswerkstoff.proStueck * buchungsAnzahl;
              
              // Prüfung auf unbegrenzte Materialien (Wasser, etc.)
              const istUnbegrenzt = giesswerkstoff.unbegrenzterVorrat === true || 
                                   giesswerkstoff.name?.toLowerCase().includes('wasser') ||
                                   giesswerkstoff.name?.toLowerCase().includes('leitungswasser');
              
              if (!istUnbegrenzt && giesswerkstoff.verfuegbar < benoetigt) {
                giesswerkstoffMangel.push({
                  name: giesswerkstoff.name,
                  benoetigt: benoetigt,
                  verfuegbar: giesswerkstoff.verfuegbar,
                  einheit: giesswerkstoff.einheit,
                  fehlend: benoetigt - giesswerkstoff.verfuegbar
                });
              }
            }
            
            if (giesswerkstoffMangel.length > 0) {
              console.error('❌ Gießwerkstoff-Mangel erkannt:', giesswerkstoffMangel);
              
              const mangelnachricht = giesswerkstoffMangel.map(gm => 
                `${gm.name}: ${gm.fehlend} ${gm.einheit} fehlen (benötigt: ${gm.benoetigt}, verfügbar: ${gm.verfuegbar})`
              ).join('\n');
              
              toast.error(
                `❌ Inventur nicht möglich!\n\nNicht genügend Gießwerkstoffe verfügbar:\n${mangelnachricht}\n\nBitte erst Gießwerkstoffe nachbestellen.`,
                {
                  duration: 8000,
                  style: {
                    background: '#f8d7da',
                    color: '#721c24'
                  }
                }
              );
              return;
            }
          }
          
          // Reguläre Fertigprodukt-Seife: Rohstoff-Verfügbarkeit prüfen
          else if (inventurForm.produktDetails?.kategorie !== 'werkstuck' && rohstoffInfo) {
            if (!rohstoffInfo) {
              toast.error('Rohstoff-Informationen nicht verfügbar. Bitte laden Sie die Seite neu.');
              return;
            }
            
            const rohstoffMangel = [];
            
            for (const rohstoff of rohstoffInfo.rohstoffe) {
              const benoetigt = rohstoff.proStueck * buchungsAnzahl;
              
              // Prüfung auf unbegrenzte Materialien (Wasser, etc.)
              const istUnbegrenzt = rohstoff.unbegrenzterVorrat === true || 
                                   rohstoff.name?.toLowerCase().includes('wasser') ||
                                   rohstoff.name?.toLowerCase().includes('leitungswasser');
              
              if (!istUnbegrenzt && rohstoff.verfuegbar < benoetigt) {
                rohstoffMangel.push({
                  name: rohstoff.name,
                  benoetigt: benoetigt,
                  verfuegbar: rohstoff.verfuegbar,
                  einheit: rohstoff.einheit,
                  fehlend: benoetigt - rohstoff.verfuegbar
                });
              }
            }
            
            if (rohstoffMangel.length > 0) {
              console.error('❌ Rohstoff-Mangel erkannt:', rohstoffMangel);
              
              const mangelnachricht = rohstoffMangel.map(rm => 
                `${rm.name}: ${rm.fehlend} ${rm.einheit} fehlen (benötigt: ${rm.benoetigt}, verfügbar: ${rm.verfuegbar})`
              ).join('\n');
              
              toast.error(
                `❌ Inventur nicht möglich!\n\nNicht genügend Rohstoffe verfügbar:\n${mangelnachricht}\n\nBitte erst Rohstoffe nachbestellen.`,
                {
                duration: 8000,
                style: {
                  maxWidth: '500px',
                  whiteSpace: 'pre-line'
                }
              }
            );
            
            return; // Inventur abbrechen
            }
          }
          
          // Zusätzliche Warnung bei kritischen Beständen (nur bei regulären Fertigprodukten)
          if (inventurForm.produktDetails?.kategorie !== 'werkstuck' && rohstoffInfo) {
            const kritischeRohstoffe = rohstoffInfo.rohstoffe.filter(rohstoff => {
              const benoetigt = rohstoff.proStueck * buchungsAnzahl;
              const verbleibt = rohstoff.verfuegbar - benoetigt;
              
              // Unbegrenzte Materialien sind nie kritisch
              const istUnbegrenzt = rohstoff.unbegrenzterVorrat === true || 
                                   rohstoff.name?.toLowerCase().includes('wasser') ||
                                   rohstoff.name?.toLowerCase().includes('leitungswasser');
              
              return !istUnbegrenzt && verbleibt >= 0 && verbleibt < rohstoff.proStueck * 2; // Weniger als 2 Produktionen übrig
            });
            
            if (kritischeRohstoffe.length > 0) {
              const kritischNachricht = kritischeRohstoffe.map(kr => 
                `${kr.name}: Nur noch ${kr.verfuegbar - (kr.proStueck * buchungsAnzahl)} ${kr.einheit} übrig`
              ).join('\n');
              
              // Warnung aber erlauben
              toast(
                `⚠️ Warnung: Kritische Rohstoff-Bestände!\n\n${kritischNachricht}\n\nBitte bald nachbestellen.`,
                {
                  duration: 6000,
                  icon: '⚠️',
                  style: {
                    maxWidth: '500px',
                    whiteSpace: 'pre-line',
                    backgroundColor: '#fff3cd',
                    borderLeft: '4px solid #ffc107',
                    color: '#856404'
                  }
                }
              );
            }
          }
        }
      }
      
      const payload = {
        typ: inventurForm.typ,
        artikelId: inventurForm.artikelId,
        neuerBestand: parseFloat(inventurForm.neuerBestand),
        notizen: inventurForm.notizen
      };

      // Optimistisches Update: UI sofort aktualisieren
      const optimisticUpdate = () => {
        const newBestandValue = parseFloat(inventurForm.neuerBestand);
        const artikelId = inventurForm.artikelId;
        
        // Korrekte Mapping für produktTyp
        let produktTyp;
        switch(inventurForm.typ) {
          case 'fertigprodukt':
            produktTyp = 'fertigprodukte';
            break;
          case 'rohseife':
            produktTyp = 'rohseifen';
            break;
          case 'duftoele':
            produktTyp = 'duftoele';
            break;
          case 'verpackungen':
            produktTyp = 'verpackungen';
            break;
          case 'zusatzinhaltsstoff':
            produktTyp = 'zusatzinhaltsstoffe';
            break;
          case 'giessform':
            produktTyp = 'giessformen';
            break;
          case 'giesswerkstoff':
            produktTyp = 'giesswerkstoff';
            break;
          case 'giesszusatzstoff':
            produktTyp = 'giesszusatzstoffe';
            break;
          default:
            console.warn('Unbekannter Produkttyp:', inventurForm.typ);
            return; // Beende Funktion wenn Typ unbekannt
        }
        
        setData(prevData => {
          // Prüfe ob das Array existiert
          if (!prevData[produktTyp] || !Array.isArray(prevData[produktTyp])) {
            console.warn('Produkttyp-Array nicht gefunden oder kein Array:', produktTyp, prevData[produktTyp]);
            return prevData; // Keine Änderung
          }
          
          return {
            ...prevData,
            [produktTyp]: prevData[produktTyp].map(item => {
              if (item._id === artikelId) {
                return {
                  ...item,
                  verfuegbareMenge: newBestandValue,
                  aktuellVorrat: newBestandValue
                };
              }
              return item;
            })
          };
        });
      };

      // Optimistisches Update: UI sofort aktualisieren
      optimisticUpdate();
      setInventurDialog(false);
      
      // ⚡ MODERNE REACT PATTERNS: State-Change-Event für andere Komponenten
      const stateChangeEvent = new CustomEvent('inventurStateChange', {
        detail: {
          type: inventurForm.typ,
          articleId: inventurForm.artikelId,
          oldValue: inventurForm.aktuellerBestand,
          newValue: parseFloat(inventurForm.neuerBestand),
          timestamp: new Date().toISOString()
        }
      });
      window.dispatchEvent(stateChangeEvent);
      
      // Kurzes visuelles Feedback für sofortige Bestätigung
      toast.loading('Inventur wird gespeichert...', { 
        id: 'inventur-save',
        duration: 2000 
      });

      const response = await fetch(`${API_BASE}/lager/inventur-new`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });

      if (response.ok) {
        // Parse result nur wenn benötigt  
        await response.json();
        
        // Erfolg: Daten sind bereits optimistisch aktualisiert
        toast.success('Inventur erfolgreich gespeichert!', { id: 'inventur-save' });
        
        // Event für ProductsPage auslösen
        window.dispatchEvent(new CustomEvent('inventoryUpdated', {
          detail: { type: inventurForm.typ, artikelId: inventurForm.artikelId }
        }));
        
        // 🔄 MODERNE REAKTIVITÄT: Nur betroffene Daten aktualisieren statt alles neu zu laden
        if (inventurForm.typ === 'fertigprodukt') {
          console.log('🔄 Fertigprodukt-Inventur: Aktualisiere gezielt Daten...');
          
          // Für Werkstücke: Gießwerkstoff-Daten aktualisieren
          if (inventurForm.produktDetails?.kategorie === 'werkstuck') {
            // Statt alle Daten neu zu laden, nur Gießwerkstoff-Daten aktualisieren
            await refreshGiesswerkstoffData();
            
            // Update auch die Gießwerkstoff-Info falls Dialog offen ist
            if (giesswerkstoffInfo && giesswerkstoffInfo.produkt && giesswerkstoffInfo.produkt.id === inventurForm.artikelId) {
              await loadGiesswerkstoffInfo(inventurForm.artikelId);
            }
          } else {
            // Für reguläre Fertigprodukte: Rohstoff-Daten aktualisieren
            await refreshRohstoffData();
            
            // Update auch die Rohstoff-Info falls Dialog offen ist
            if (rohstoffInfo && rohstoffInfo.produkt && rohstoffInfo.produkt.id === inventurForm.artikelId) {
              await loadRohstoffInfo(inventurForm.artikelId);
            }
          }
        } else {
          // Bei anderen Produkttypen: Nur den betroffenen Typ im State aktualisieren
          updateSingleProductType(inventurForm.typ, inventurForm.artikelId, {
            aktuellVorrat: parseFloat(inventurForm.neuerBestand),
            verfuegbareMenge: parseFloat(inventurForm.neuerBestand)
          });
        }
        
        // Wenn der Historie-Dialog für das gleiche Item offen ist, aktualisiere die Historie
        if (historyDialog && selectedItem && selectedItem._id === inventurForm.artikelId) {
          await openHistoryDialog(selectedItem, currentTab.key);
        }
      } else {
        // Fehler: Rollback der optimistischen Änderungen
        await loadAllData();
        const error = await response.json();
        toast.error('Fehler beim Speichern: ' + (error.message || 'Unbekannter Fehler'), { id: 'inventur-save' });
      }
    } catch (error) {
      console.error('Fehler beim Speichern der Inventur:', error);
      toast.error('Fehler beim Speichern der Inventur', { id: 'inventur-save' });
      // Bei Netzwerkfehler: Daten neu laden für Konsistenz
      await loadAllData();
    } finally {
      setSaving(false);
    }
  };

  // Erweiterte Filter-Funktion für universelle Suche
  const filterItems = (items, searchTerm) => {
    // Sicherheitsprüfung: Wenn items undefined oder kein Array ist
    if (!items || !Array.isArray(items)) {
      console.warn('filterItems: items ist undefined oder kein Array:', items);
      return [];
    }
    
    if (!searchTerm) return items;
    
    const search = searchTerm.toLowerCase();
    
    // Hilfsfunktion für sichere String-Konvertierung
    const safeString = (value) => {
      if (value === null || value === undefined) return '';
      if (typeof value === 'string') return value;
      if (typeof value === 'number') return value.toString();
      if (Array.isArray(value)) return value.join(' ');
      if (typeof value === 'object') return JSON.stringify(value);
      return String(value);
    };
    
    return items.filter(item => {
      try {
        // Grundlegende Felder (für alle Produkttypen)
        const matchesBasic = 
          safeString(item.bezeichnung || item.name).toLowerCase().includes(search) ||
          safeString(item.inventarnummer).toLowerCase().includes(search) ||
          safeString(item.article_number).toLowerCase().includes(search) ||
          safeString(item.beschreibung || item.description).toLowerCase().includes(search) ||
          safeString(item.seife).toLowerCase().includes(search) ||
          safeString(item.aroma).toLowerCase().includes(search) ||
          safeString(item.category).toLowerCase().includes(search) ||
          safeString(item.price).includes(search) ||
          safeString(item.stock?.quantity).includes(search);
        
        // Rohseife-spezifische Felder
        const matchesRohseife = 
          safeString(item.farbe).toLowerCase().includes(search) ||
          safeString(item.lieferant).toLowerCase().includes(search) ||
          safeString(item.gesamtInGramm).includes(search) ||
          safeString(item.ekPreis).includes(search) ||
          safeString(item.preisProGramm).includes(search) ||
          safeString(item.preisPro10Gramm).includes(search) ||
          safeString(item.aktuellVorrat).includes(search) ||
          safeString(item.mindestbestand).includes(search);
        
        // Duftöl-spezifische Felder
        const matchesDuftoele = 
          safeString(item.hersteller).toLowerCase().includes(search) ||
          safeString(item.duftrichtung).toLowerCase().includes(search) ||
          safeString(item.intensitaet).toLowerCase().includes(search) ||
          safeString(item.gesamtInMl).includes(search) ||
          safeString(item.tropfenProMl).includes(search) ||
          safeString(item.anzahlTropfen).includes(search) ||
          safeString(item.kostenProTropfen).includes(search) ||
          safeString(item.empfohlungProSeife).includes(search) ||
          safeString(item.maximalProSeife).includes(search) ||
          safeString(item.haltbarkeitMonate).includes(search) ||
          safeString(item.lagertemperatur).toLowerCase().includes(search);
        
        // Verpackung-spezifische Felder
        const matchesVerpackungen = 
          safeString(item.form).toLowerCase().includes(search) ||
          safeString(item.groesse).toLowerCase().includes(search) ||
          safeString(item.material).toLowerCase().includes(search) ||
          safeString(item.menge).includes(search) ||
          safeString(item.kostenInEuro).includes(search) ||
          safeString(item.kostenProStueck).includes(search) ||
          safeString(item.maximalGewicht).includes(search) ||
          safeString(item.notizen).toLowerCase().includes(search);
        
        // Fertigprodukt-spezifische Felder
        const matchesFertigprodukte = 
          safeString(item.shortDescription).toLowerCase().includes(search) ||
          safeString(item.originalPrice).includes(search) ||
          safeString(item.ingredients).toLowerCase().includes(search) ||
          safeString(item.weight).includes(search) ||
          safeString(item.sku).toLowerCase().includes(search) ||
          safeString(item.tags).toLowerCase().includes(search);

        // Gießformen-spezifische Felder
        const matchesGiessformen =
          safeString(item.name).toLowerCase().includes(search) ||
          safeString(item.inventarnummer).toLowerCase().includes(search) ||
          safeString(item.form).toLowerCase().includes(search) ||
          safeString(item.material).toLowerCase().includes(search) ||
          safeString(item.volumenMl).includes(search) ||
          safeString(item.verwendungen).includes(search);
        
        return matchesBasic || matchesRohseife || matchesDuftoele || matchesVerpackungen || matchesFertigprodukte || matchesGiessformen;
      } catch (error) {
        console.warn('Fehler beim Filtern eines Items:', error, item);
        return false;
      }
    });
  };

  // Status-Chip-Komponente
  const StatusChip = ({ isActive, productType = 'fertigprodukt' }) => {
    if (productType === 'fertigprodukt') {
      return isActive ? (
        <Chip
          icon={<CheckCircleIcon />}
          label="Aktiv"
          color="success"
          size="small"
          variant="outlined"
        />
      ) : (
        <Chip
          icon={<CancelIcon />}
          label="Inaktiv"
          color="error"
          size="small"
          variant="outlined"
        />
      );
    } else {
      // Für Rohstoffe, Duftöle, Verpackungen
      return isActive ? (
        <Chip
          icon={<VisibilityIcon />}
          label="Verfügbar"
          color="success"
          size="small"
          variant="outlined"
        />
      ) : (
        <Chip
          icon={<VisibilityOffIcon />}
          label="Nicht verfügbar"
          color="warning"
          size="small"
          variant="outlined"
        />
      );
    }
  };

  // Tab-Inhalte definieren
  const tabs = [
    {
      label: 'Fertigprodukte',
      key: 'fertigprodukte',
      icon: '🧼',
      columns: [
        { key: 'bilder', label: 'Bild', width: '80px' },
        { key: 'name', label: 'Produktname', width: '200px' },
        { key: 'kategorie', label: 'Kategorie', width: '120px' },
        { key: 'seife', label: 'Seife', width: '120px' },
        { key: 'aroma', label: 'Aroma', width: '120px' },
        { key: 'gramm', label: 'Gewicht', width: '80px' },
        { key: 'bestand', label: 'Bestand', width: '100px' },
        { key: 'preis', label: 'Preis', width: '80px' },
        { key: 'aktiv', label: 'Status', width: '100px' },
        { key: 'reihenfolge', label: 'Reihenfolge', width: '80px' },
        { key: 'actions', label: 'Aktionen', width: '120px' }
      ]
    },
    {
      label: 'Rohseifen',
      key: 'rohseifen',
      icon: '🥥',
      columns: [
        { key: 'bezeichnung', label: 'Bezeichnung', width: '200px' },
        { key: 'beschreibung', label: 'Beschreibung', width: '300px' },
        { key: 'bestand', label: 'Bestand', width: '100px' },
        { key: 'preis_pro_kg', label: 'Preis/kg', width: '100px' },
        { key: 'verfuegbar', label: 'Status', width: '120px' },
        { key: 'mindestbestand', label: 'Mindestbestand', width: '120px' },
        { key: 'actions', label: 'Aktionen', width: '120px' }
      ]
    },
    {
      label: 'Duftöle',
      key: 'duftoele',
      icon: '🌸',
      columns: [
        { key: 'bezeichnung', label: 'Bezeichnung', width: '200px' },
        { key: 'beschreibung', label: 'Beschreibung', width: '300px' },
        { key: 'bestand', label: 'Bestand', width: '100px' },
        { key: 'preis_pro_ml', label: 'Preis/ml', width: '100px' },
        { key: 'verfuegbar', label: 'Status', width: '120px' },
        { key: 'mindestbestand', label: 'Mindestbestand', width: '120px' },
        { key: 'actions', label: 'Aktionen', width: '120px' }
      ]
    },
    {
      label: 'Verpackungen',
      key: 'verpackungen',
      icon: '📦',
      columns: [
        { key: 'bezeichnung', label: 'Bezeichnung', width: '200px' },
        { key: 'beschreibung', label: 'Beschreibung', width: '300px' },
        { key: 'bestand', label: 'Bestand', width: '100px' },
        { key: 'preis_pro_stueck', label: 'Preis/Stück', width: '100px' },
        { key: 'verfuegbar', label: 'Status', width: '120px' },
        { key: 'mindestbestand', label: 'Mindestbestand', width: '120px' },
        { key: 'actions', label: 'Aktionen', width: '120px' }
      ]
    },
    {
      label: 'Zusatzinhaltsstoffe',
      key: 'zusatzinhaltsstoffe',
      icon: '🧪',
      columns: [
        { key: 'bezeichnung', label: 'Bezeichnung', width: '200px' },
        { key: 'typ', label: 'Typ', width: '120px' },
        { key: 'beschreibung', label: 'Beschreibung', width: '250px' },
        { key: 'bestand', label: 'Bestand', width: '100px' },
        { key: 'preis_pro_gramm', label: 'Preis/g', width: '100px' },
        { key: 'dosierung', label: 'Dosierung', width: '120px' },
        { key: 'verfuegbar', label: 'Status', width: '120px' },
        { key: 'actions', label: 'Aktionen', width: '120px' }
      ]
    },
    {
      label: 'Gießformen',
      key: 'giessformen',
      icon: '🥻',
      columns: [
        { key: 'inventarnummer', label: 'Inventar-Nr.', width: '120px' },
        { key: 'name', label: 'Name', width: '200px' },
        { key: 'form', label: 'Form', width: '120px' },
        { key: 'material', label: 'Material', width: '120px' },
        { key: 'volumenMl', label: 'Volumen (ml)', width: '120px' },
        { key: 'zustand', label: 'Zustand', width: '120px' },
        { key: 'verfuegbar', label: 'Status', width: '120px' },
        { key: 'actions', label: 'Aktionen', width: '120px' }
      ]
    },
    {
      label: 'Gießwerkstoffe',
      key: 'giesswerkstoff',
      icon: '🧋',
      columns: [
        { key: 'bezeichnung', label: 'Bezeichnung', width: '200px' },
        { key: 'typ', label: 'Typ', width: '120px' },
        { key: 'konsistenz', label: 'Konsistenz', width: '120px' },
        { key: 'bestand', label: 'Bestand', width: '100px' },
        { key: 'preis_pro_einheit', label: 'Preis/Einheit', width: '120px' },
        { key: 'einheit', label: 'Einheit', width: '80px' },
        { key: 'verfuegbar', label: 'Status', width: '120px' },
        { key: 'actions', label: 'Aktionen', width: '120px' }
      ]
    },
    {
      label: 'Gießzusatzstoffe',
      key: 'giesszusatzstoffe',
      icon: '💧',
      columns: [
        { key: 'bezeichnung', label: 'Bezeichnung', width: '200px' },
        { key: 'typ', label: 'Typ', width: '120px' },
        { key: 'beschreibung', label: 'Beschreibung', width: '250px' },
        { key: 'bestand', label: 'Bestand', width: '100px' },
        { key: 'preis_pro_einheit', label: 'Preis/Einheit', width: '120px' },
        { key: 'einheit', label: 'Einheit', width: '80px' },
        { key: 'verfuegbar', label: 'Status', width: '120px' },
        { key: 'actions', label: 'Aktionen', width: '120px' }
      ]
    }
  ];

  const currentTab = tabs[activeTab];
  const currentData = filterItems(currentTabData, searchTerm);

  // Render-Funktionen für verschiedene Zellentypen
  const renderCell = (item, column) => {
    switch (column.key) {
      case 'bilder':
        const imageUrl = getPortfolioImageUrl(item);
        const placeholderChar = (item.name || item.bezeichnung || '?')[0];
        
        return (
          <Box sx={{ width: 50, height: 50 }}>
            <LazyImage
              src={imageUrl}
              alt={item.name || item.bezeichnung || 'Produkt'}
              fallbackSrc={getPlaceholderImage(placeholderChar)}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                borderRadius: '4px'
              }}
              sizes="50px"
            />
          </Box>
        );
      
      case 'aktiv':
        return <StatusChip isActive={item.aktiv} productType="fertigprodukt" />;
      
      case 'verfuegbar':
        return <StatusChip isActive={item.verfuegbar} productType="rohstoff" />;
      
      case 'preis':
        return item.preis ? `€${item.preis.toFixed(2)}` : '-';
      
      case 'preis_pro_kg':
        return item.preis_pro_kg ? `€${item.preis_pro_kg.toFixed(2)}` : '-';
      
      case 'preis_pro_ml':
        return item.preis_pro_ml ? `€${item.preis_pro_ml.toFixed(2)}` : '-';
      
      case 'preis_pro_stueck':
        return item.preis_pro_stueck ? `€${item.preis_pro_stueck.toFixed(2)}` : '-';
      
      case 'preis_pro_gramm':
        return item.preisProGramm ? `€${item.preisProGramm.toFixed(4)}` : '-';
      
      case 'preis_pro_einheit':
        return item.preisProEinheit ? `€${item.preisProEinheit.toFixed(2)}` : '-';
      
      case 'inventarnummer':
        return item.inventarnummer || '-';
      
      case 'form':
        if (currentTab.key === 'giessformen') {
          const formLabels = {
            'rund': 'Rund',
            'oval': 'Oval', 
            'quadratisch': 'Quadratisch',
            'rechteckig': 'Rechteckig',
            'herz': 'Herz',
            'stern': 'Stern',
            'blume': 'Blume',
            'tier': 'Tier',
            'figur': 'Figur',
            'abstrakt': 'Abstrakt',
            'sonstiges': 'Sonstiges'
          };
          return (
            <Chip 
              label={formLabels[item.form] || item.form}
              size="small"
              color="secondary"
              variant="outlined"
            />
          );
        }
        return '-';
      
      case 'material':
        return item.material || '-';
      
      case 'volumenMl':
        return item.volumenMl ? `${item.volumenMl}ml` : '-';
      
      case 'zustand':
        if (currentTab.key === 'giessformen') {
          const zustandColors = {
            'neu': 'success',
            'gut': 'primary', 
            'gebraucht': 'warning',
            'beschaedigt': 'error',
            'repariert': 'info'
          };
          return (
            <Chip 
              label={item.zustand || 'unbekannt'}
              size="small"
              color={zustandColors[item.zustand] || 'default'}
              variant="outlined"
            />
          );
        }
        return '-';
      
      case 'konsistenz':
        if (currentTab.key === 'giesswerkstoff') {
          return (
            <Chip 
              label={item.konsistenz || 'unbekannt'}
              size="small"
              color="primary"
              variant="outlined"
            />
          );
        }
        return '-';
      
      case 'einheit':
        return item.einheit || '-';
      
      case 'typ':
        if (currentTab.key === 'zusatzinhaltsstoffe') {
          const typLabels = {
            'aktivkohle': 'Aktivkohle',
            'peeling': 'Peeling',
            'farbe': 'Farbe',
            'duftstoff': 'Duftstoff',
            'pflegend': 'Pflegend',
            'sonstiges': 'Sonstiges'
          };
          return (
            <Chip 
              label={typLabels[item.typ] || item.typ}
              size="small"
              color="primary"
              variant="outlined"
            />
          );
        }
        return '-';
      
      case 'dosierung':
        if (currentTab.key === 'zusatzinhaltsstoffe') {
          return (
            <Box>
              <Typography variant="body2">
                {(item.empfohleneDosierung !== undefined && item.empfohleneDosierung !== null) 
                  ? item.empfohleneDosierung 
                  : (item.dosierung?.empfohleneProzentzahl || 0.5)}g
              </Typography>
              <Typography variant="caption" color="text.secondary">
                pro 10g Rohseife
              </Typography>
            </Box>
          );
        }
        return '-';
      
      case 'gramm':
        return item.gramm ? `${item.gramm}g` : '-';
      
      case 'kategorie':
        if (currentTab.key === 'fertigprodukte' && item.kategorie) {
          const kategorieLabels = {
            'seife': 'Seife',
            'werkstuck': 'Werkstück',
            'druck3d': '3D-Druck',
            'deko': 'Deko-Unikat',
            'bilder': 'Bild',
            'plotter': 'Plotterarbeit',
            'schmuck': 'Schmuck'
          };
          const kategorieColors = {
            'seife': 'primary',
            'werkstuck': 'secondary',
            'druck3d': 'info',
            'deko': 'warning',
            'bilder': 'success',
            'plotter': 'info',
            'schmuck': 'success'
          };
          const kategorieIcons = {
            'seife': '🧼',
            'werkstuck': '🎨',
            'druck3d': '🖨️',
            'deko': '🪵',
            'bilder': '🖼️',
            'plotter': '✏️',
            'schmuck': '💍'
          };
          return (
            <Chip 
              label={`${kategorieIcons[item.kategorie] || ''} ${kategorieLabels[item.kategorie] || item.kategorie}`}
              size="small"
              color={kategorieColors[item.kategorie] || 'default'}
              variant="outlined"
            />
          );
        }
        return '-';
      
      case 'bestand':
        // Je nach Produkttyp verschiedene Bestandsfelder und Einheiten anzeigen
        if (currentTab.key === 'fertigprodukte') {
          // Bestand kann ein Objekt oder Zahl sein
          let bestand = 0;
          if (typeof item.bestand === 'object') {
            bestand = item.bestand?.menge || item.verfuegbareMenge || 0;
          } else {
            bestand = item.verfuegbareMenge || item.bestand || 0;
          }
          return (
            <Box sx={{ 
              display: 'flex', 
              alignItems: 'center', 
              color: bestand <= (item.mindestbestand || 0) ? 'error.main' : 'text.primary',
              fontWeight: bestand <= (item.mindestbestand || 0) ? 'bold' : 'normal'
            }}>
              {bestand} Stück
              {bestand <= (item.mindestbestand || 0) && (
                <Box 
                  component="span" 
                  sx={{ 
                    ml: 0.5, 
                    fontSize: '12px',
                    color: 'error.main'
                  }}
                >
                  ⚠️
                </Box>
              )}
            </Box>
          );
        } else if (currentTab.key === 'rohseifen') {
          const bestand = item.aktuellVorrat || 0;
          return (
            <Box sx={{ 
              display: 'flex', 
              alignItems: 'center', 
              color: bestand <= (item.mindestbestand || 0) ? 'error.main' : 'text.primary',
              fontWeight: bestand <= (item.mindestbestand || 0) ? 'bold' : 'normal'
            }}>
              {bestand}g
              {bestand <= (item.mindestbestand || 0) && (
                <Box 
                  component="span" 
                  sx={{ 
                    ml: 0.5, 
                    fontSize: '12px',
                    color: 'error.main'
                  }}
                >
                  ⚠️
                </Box>
              )}
            </Box>
          );
        } else if (currentTab.key === 'duftoele') {
          const bestand = item.aktuellVorrat || 0;
          return (
            <Box sx={{ 
              display: 'flex', 
              alignItems: 'center', 
              color: bestand <= (item.mindestbestand || 0) ? 'error.main' : 'text.primary',
              fontWeight: bestand <= (item.mindestbestand || 0) ? 'bold' : 'normal'
            }}>
              {bestand}ml
              {bestand <= (item.mindestbestand || 0) && (
                <Box 
                  component="span" 
                  sx={{ 
                    ml: 0.5, 
                    fontSize: '12px',
                    color: 'error.main'
                  }}
                >
                  ⚠️
                </Box>
              )}
            </Box>
          );
        } else if (currentTab.key === 'verpackungen') {
          const bestand = item.aktuellVorrat || 0;
          return (
            <Box sx={{ 
              display: 'flex', 
              alignItems: 'center', 
              color: bestand <= (item.mindestbestand || 0) ? 'error.main' : 'text.primary',
              fontWeight: bestand <= (item.mindestbestand || 0) ? 'bold' : 'normal'
            }}>
              {bestand} Stück
              {bestand <= (item.mindestbestand || 0) && (
                <Box 
                  component="span" 
                  sx={{ 
                    ml: 0.5, 
                    fontSize: '12px',
                    color: 'error.main'
                  }}
                >
                  ⚠️
                </Box>
              )}
            </Box>
          );
        } else if (currentTab.key === 'zusatzinhaltsstoffe') {
          // Bestand aus bestand-Objekt oder direktem Feld
          let bestand = 0;
          if (item.bestand && typeof item.bestand === 'object') {
            bestand = item.bestand.menge || 0;
          } else {
            bestand = item.aktuellVorrat || 0;
          }
          
          return (
            <Box sx={{ 
              display: 'flex', 
              alignItems: 'center', 
              color: bestand <= (item.mindestbestand || 0) ? 'error.main' : 'text.primary',
              fontWeight: bestand <= (item.mindestbestand || 0) ? 'bold' : 'normal'
            }}>
              {bestand}g
              {bestand <= (item.mindestbestand || 0) && (
                <Box 
                  component="span" 
                  sx={{ 
                    ml: 0.5, 
                    fontSize: '12px',
                    color: 'error.main'
                  }}
                >
                  ⚠️
                </Box>
              )}
            </Box>
          );
        } else if (currentTab.key === 'giessformen') {
          // Gießformen haben meist eine feste Anzahl (meist 1)
          const anzahl = item.anzahl || 1;
          return (
            <Box sx={{ 
              display: 'flex', 
              alignItems: 'center'
            }}>
              {anzahl} Stück
            </Box>
          );
        } else if (currentTab.key === 'giesswerkstoff') {
          const bestand = item.aktuellerBestand || 0;
          const einheit = item.einheit || 'g';
          return (
            <Box sx={{ 
              display: 'flex', 
              alignItems: 'center', 
              color: bestand <= (item.mindestbestand || 0) ? 'error.main' : 'text.primary',
              fontWeight: bestand <= (item.mindestbestand || 0) ? 'bold' : 'normal'
            }}>
              {bestand}{einheit}
              {bestand <= (item.mindestbestand || 0) && (
                <Box 
                  component="span" 
                  sx={{ 
                    ml: 0.5, 
                    fontSize: '12px',
                    color: 'error.main'
                  }}
                >
                  ⚠️
                </Box>
              )}
            </Box>
          );
        } else if (currentTab.key === 'giesszusatzstoffe') {
          const bestand = item.aktuellerBestand || 0;
          const einheit = item.einheit || 'ml';
          
          // Prüfe auf unendlich verfügbare Artikel (wie Leitungswasser)
          if (isInfinitelyAvailable(item)) {
            return (
              <Box sx={{ 
                display: 'flex', 
                alignItems: 'center',
                color: 'success.main',
                fontWeight: 'bold'
              }}>
                ∞ (unbegrenzt)
              </Box>
            );
          }
          
          return (
            <Box sx={{ 
              display: 'flex', 
              alignItems: 'center', 
              color: bestand <= (item.mindestbestand || 0) ? 'error.main' : 'text.primary',
              fontWeight: bestand <= (item.mindestbestand || 0) ? 'bold' : 'normal'
            }}>
              {bestand}{einheit}
              {bestand <= (item.mindestbestand || 0) && (
                <Box 
                  component="span" 
                  sx={{ 
                    ml: 0.5, 
                    fontSize: '12px',
                    color: 'error.main'
                  }}
                >
                  ⚠️
                </Box>
              )}
            </Box>
          );
        }
        return '-';
      
      case 'mindestbestand':
        return item.mindestbestand || '-';
      
      case 'reihenfolge':
        return item.reihenfolge || '-';
      
      case 'actions':
        // Verstecke Inventur-Actions für unendlich verfügbare Artikel
        if (isInfinitelyAvailable(item)) {
          return (
            <Box sx={{ display: 'flex', alignItems: 'center' }}>
              <Typography variant="caption" color="success.main" sx={{ fontWeight: 'bold', fontSize: '0.75rem' }}>
                Unbegrenzt verfügbar
              </Typography>
            </Box>
          );
        }
        
        return (
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Tooltip title="Inventur">
              <IconButton
                size="small"
                color="primary"
                onClick={() => openInventurDialog(item, currentTab.key)}
              >
                <EditIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Historie">
              <IconButton
                size="small"
                color="secondary"
                onClick={() => openHistoryDialog(item, currentTab.key)}
              >
                <HistoryIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Box>
        );
      
      case 'beschreibung':
        if (typeof item.beschreibung === 'object' && item.beschreibung !== null) {
          return item.beschreibung.kurz || item.beschreibung.lang || '-';
        }
        return item.beschreibung || '-';
      
      default:
        const value = item[column.key];
        if (typeof value === 'object' && value !== null) {
          // Für Objekte versuchen wir einen String-Wert zu finden
          if (value.kurz) return value.kurz;
          if (value.lang) return value.lang;
          if (value.name) return value.name;
          if (value.titel) return value.titel;
          return JSON.stringify(value);
        }
        return value || '-';
    }
  };

  return (
    <Container 
      maxWidth="xl" 
      sx={{ 
        mt: isMobile ? 2 : 4, 
        mb: isMobile ? 2 : 4,
        px: isMobile ? 1 : 3 
      }}
    >
      {/* Header - Mobile optimiert */}
      <Box sx={{ 
        display: 'flex', 
        alignItems: 'center', 
        mb: isMobile ? 2 : 3,
        flexDirection: isMobile ? 'column' : 'row',
        textAlign: isMobile ? 'center' : 'left'
      }}>
        <InventoryIcon sx={{ 
          fontSize: isMobile ? 32 : 40, 
          mr: isMobile ? 0 : 2, 
          mb: isMobile ? 1 : 0,
          color: 'primary.main' 
        }} />
        <Typography 
          variant={isMobile ? "h5" : "h4"} 
          component="h1" 
          sx={{ flexGrow: 1 }}
        >
          Lagerverwaltung
        </Typography>
      </Box>

      {/* Info-Card - Nur Desktop */}
      {!isMobile && (
        <Card sx={{ mb: 3 }}>
          <CardContent>
            <Alert severity="info">
              Fertigprodukte mit "Aktiv" (grün) 
              sind für Kunden im Frontend sichtbar. 
              "Inaktiv" (rot) bedeutet nicht sichtbar für Kunden.
            </Alert>
          </CardContent>
        </Card>
      )}

      {/* Navigation - Responsive */}
      <Paper sx={{ mb: 3 }}>
        {isMobile ? (
          // Mobile: Dropdown-Auswahl
          <Box sx={{ p: 2 }}>
            <FormControl fullWidth size="small">
              <InputLabel id="lager-category-select-label">Lager-Kategorie</InputLabel>
              <Select
                labelId="lager-category-select-label"
                id="lager-category-select"
                value={activeTab}
                label="Lager-Kategorie"
                onChange={(e) => {
                  setActiveTab(e.target.value);
                  setShowInactiveItems(false);
                  setSearchTerm('');
                }}
                sx={{ bgcolor: 'background.paper' }}
              >
                {tabs.map((tab, index) => (
                  <MenuItem key={tab.key} value={index}>
                    {tab.icon} {tab.label} ({data[tab.key]?.length || 0})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Box>
        ) : (
          // Desktop: Normale Tabs
          <Tabs
            value={activeTab}
            onChange={(e, newValue) => {
              setActiveTab(newValue);
              setShowInactiveItems(false);
              setSearchTerm('');
            }}
            variant="fullWidth"
            sx={{
              '& .MuiTab-root': {
                minWidth: 'auto',
                minHeight: 48,
                fontSize: '1rem',
                padding: '12px 16px',
                textTransform: 'none'
              },
              '& .MuiTabs-flexContainer': {
                justifyContent: 'space-between'
              }
            }}
          >
            {tabs.map((tab, index) => (
              <Tab
                key={tab.key}
                label={
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <span>{tab.icon}</span>
                    <span>{tab.label}</span>
                    <Chip
                      label={data[tab.key]?.length || 0}
                      size="small"
                      color={activeTab === index ? "primary" : "default"}
                    />
                  </Box>
                }
              />
            ))}
          </Tabs>
        )}
      </Paper>

      {/* Erweiterte Suche */}
      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ p: isMobile ? 2 : 3 }}>
          <Stack spacing={isMobile ? 1.5 : 2}>
            <TextField
              fullWidth
              size={isMobile ? "small" : "medium"}
              placeholder={
                currentTab.key === 'fertigprodukte' ? "Suche nach Produkten (Name, Beschreibung, Kategorie, Preis, SKU, Tags...)" :
                currentTab.key === 'rohseifen' ? "Suche nach Rohseifen (Name, Farbe, Lieferant, Preis, Vorrat...)" :
                currentTab.key === 'duftoele' ? "Suche nach Duftölen (Name, Hersteller, Duftrichtung, Intensität...)" :
                "Suche nach Verpackungen (Name, Material, Form, Größe, Notizen...)"
              }
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon />
                  </InputAdornment>
                ),
                endAdornment: searchTerm && (
                  <InputAdornment position="end">
                    <IconButton
                      size="small"
                      onClick={() => setSearchTerm('')}
                      edge="end"
                    >
                      <ClearIcon />
                    </IconButton>
                  </InputAdornment>
                )
              }}
            />
            
            {/* Filter für aktive/inaktive Items */}
            <Box sx={{ 
              display: 'flex', 
              gap: isMobile ? 0.5 : 1, 
              alignItems: 'center', 
              flexWrap: 'wrap',
              flexDirection: isMobile ? 'row' : 'row'
            }}>
              <Button
                variant={showInactiveItems ? "contained" : "outlined"}
                color={showInactiveItems ? "warning" : "primary"}
                size="small"
                startIcon={showInactiveItems ? <VisibilityOffIcon /> : <VisibilityIcon />}
                onClick={() => setShowInactiveItems(!showInactiveItems)}
                sx={{ 
                  fontSize: isMobile ? '0.75rem' : '0.875rem',
                  px: isMobile ? 1 : 2,
                  py: isMobile ? 0.5 : 1,
                  minWidth: 'auto'
                }}
              >
                {showInactiveItems 
                  ? (activeTab === 0 ? (isMobile ? 'Inaktiv' : 'Inaktive Produkte') : (isMobile ? 'Nicht verfügbar' : 'Nicht verfügbare Items'))
                  : (activeTab === 0 ? (isMobile ? 'Aktiv' : 'Aktive Produkte') : (isMobile ? 'Verfügbar' : 'Verfügbare Items'))
                }
              </Button>
              
              {/* Kategorie-Filter nur für Fertigprodukte (Tab 0) */}
              {activeTab === 0 && (
                <>
                  <Button
                    variant={categoryFilter.seifen ? "contained" : "outlined"}
                    color={categoryFilter.seifen ? "secondary" : "primary"}
                    size="small"
                    onClick={() => setCategoryFilter(prev => ({ ...prev, seifen: !prev.seifen }))}
                    sx={{ 
                      fontSize: isMobile ? '0.75rem' : '0.875rem',
                      px: isMobile ? 1 : 2,
                      py: isMobile ? 0.5 : 1,
                      minWidth: 'auto'
                    }}
                  >
                    🧼 Seifen
                  </Button>
                  <Button
                    variant={categoryFilter.werkstucke ? "contained" : "outlined"}
                    color={categoryFilter.werkstucke ? "secondary" : "primary"}
                    size="small"
                    onClick={() => setCategoryFilter(prev => ({ ...prev, werkstucke: !prev.werkstucke }))}
                    sx={{ 
                      fontSize: isMobile ? '0.75rem' : '0.875rem',
                      px: isMobile ? 1 : 2,
                      py: isMobile ? 0.5 : 1,
                      minWidth: 'auto'
                    }}
                  >
                    🎨 Werkstücke
                  </Button>
                  <Button
                    variant={categoryFilter.druck3d ? "contained" : "outlined"}
                    color={categoryFilter.druck3d ? "secondary" : "primary"}
                    size="small"
                    onClick={() => setCategoryFilter(prev => ({ ...prev, druck3d: !prev.druck3d }))}
                    sx={{ 
                      fontSize: isMobile ? '0.75rem' : '0.875rem',
                      px: isMobile ? 1 : 2,
                      py: isMobile ? 0.5 : 1,
                      minWidth: 'auto'
                    }}
                  >
                    🖨️ 3D-Druck
                  </Button>
                  <Button
                    variant={categoryFilter.deko ? "contained" : "outlined"}
                    color={categoryFilter.deko ? "secondary" : "primary"}
                    size="small"
                    onClick={() => setCategoryFilter(prev => ({ ...prev, deko: !prev.deko }))}
                    sx={{ 
                      fontSize: isMobile ? '0.75rem' : '0.875rem',
                      px: isMobile ? 1 : 2,
                      py: isMobile ? 0.5 : 1,
                      minWidth: 'auto'
                    }}
                  >
                    🪵 Deko-Unikate
                  </Button>
                  <Button
                    variant={categoryFilter.bilder ? "contained" : "outlined"}
                    color={categoryFilter.bilder ? "secondary" : "primary"}
                    size="small"
                    onClick={() => setCategoryFilter(prev => ({ ...prev, bilder: !prev.bilder }))}
                    sx={{ 
                      fontSize: isMobile ? '0.75rem' : '0.875rem',
                      px: isMobile ? 1 : 2,
                      py: isMobile ? 0.5 : 1,
                      minWidth: 'auto'
                    }}
                  >
                    🖼️ Bilder
                  </Button>
                  <Button
                    variant={categoryFilter.plotter ? "contained" : "outlined"}
                    color={categoryFilter.plotter ? "secondary" : "primary"}
                    size="small"
                    onClick={() => setCategoryFilter(prev => ({ ...prev, plotter: !prev.plotter }))}
                    sx={{ 
                      fontSize: isMobile ? '0.75rem' : '0.875rem',
                      px: isMobile ? 1 : 2,
                      py: isMobile ? 0.5 : 1,
                      minWidth: 'auto'
                    }}
                  >
                    ✏️ Plotterarbeiten
                  </Button>
                  <Button
                    variant={categoryFilter.schmuck ? "contained" : "outlined"}
                    color={categoryFilter.schmuck ? "secondary" : "primary"}
                    size="small"
                    onClick={() => setCategoryFilter(prev => ({ ...prev, schmuck: !prev.schmuck }))}
                    sx={{ 
                      fontSize: isMobile ? '0.75rem' : '0.875rem',
                      px: isMobile ? 1 : 2,
                      py: isMobile ? 0.5 : 1,
                      minWidth: 'auto'
                    }}
                  >
                    💍 Schmuck
                  </Button>
                </>
              )}
              
              <Chip
                size="small"
                label={`${currentData.length} von ${data[currentTab.key]?.length || 0}`}
                color="primary"
                variant="outlined"
                sx={{ 
                  fontSize: isMobile ? '0.7rem' : '0.75rem',
                  height: isMobile ? 24 : 'auto',
                  '& .MuiChip-label': {
                    px: isMobile ? 0.5 : 1
                  }
                }}
              />
            </Box>
            
            {searchTerm && (
              <Box sx={{ 
                display: 'flex', 
                gap: 1, 
                alignItems: 'center', 
                flexWrap: 'wrap',
                flexDirection: isMobile ? 'column' : 'row'
              }}>
                <Chip
                  size={isMobile ? "medium" : "small"}
                  label={`Ergebnisse: ${currentData.length} von ${data[currentTab.key]?.length || 0}`}
                  color="primary"
                  variant="outlined"
                  sx={{ 
                    width: isMobile ? '100%' : 'auto',
                    justifyContent: isMobile ? 'center' : 'flex-start'
                  }}
                />
                <Chip
                  size={isMobile ? "medium" : "small"}
                  label={`Suchbegriff: "${searchTerm}"`}
                  color="secondary"
                  variant="outlined"
                  onDelete={() => setSearchTerm('')}
                  sx={{ 
                    width: isMobile ? '100%' : 'auto',
                    justifyContent: isMobile ? 'center' : 'flex-start'
                  }}
                />
              </Box>
            )}
          </Stack>
        </CardContent>
      </Card>

      {/* Tabelle für Desktop, Cards für Mobile */}
      {isMobile ? (
        // Mobile Card Layout
        <Stack spacing={2}>
          {loading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
              <CircularProgress />
            </Box>
          ) : currentData.length === 0 ? (
            <Card>
              <CardContent sx={{ textAlign: 'center', py: 4 }}>
                <Typography variant="body1" color="text.secondary">
                  {searchTerm ? 
                    `Keine ${currentTab.label} gefunden, die "${searchTerm}" entsprechen.` :
                    `Keine ${currentTab.label} vorhanden.`
                  }
                </Typography>
              </CardContent>
            </Card>
          ) : (
            currentData.map((item, index) => {
              return (
                <Card 
                  key={item._id || index}
                  sx={{ 
                    opacity: (currentTab?.key === 'fertigprodukte' && !item.aktiv) || 
                            (currentTab?.key !== 'fertigprodukte' && !item.verfuegbar) ? 0.6 : 1,
                    '&:active': { transform: 'scale(0.98)' }
                  }}
                >
                  <CardContent sx={{ pb: 1, px: isMobile ? 1.5 : 2, py: isMobile ? 1.5 : 2 }}>
                    {/* Header mit Name und Status (für Gießformen: Inventarnummer oben, Name unten) */}
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
                      <Box sx={{ flex: 1, mr: 1 }}>
                        <Typography variant="h6" sx={{ fontSize: '1.1rem', lineHeight: 1.2 }}>
                          {currentTab?.key === 'giessformen' && item.inventarnummer ? item.inventarnummer : (item.name || item.bezeichnung || 'Unbekannt')}
                        </Typography>
                        {currentTab?.key === 'giessformen' && item.name ? (
                          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                            {item.name}
                          </Typography>
                        ) : item.beschreibung && (
                          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                            {typeof item.beschreibung === 'object' 
                              ? (item.beschreibung.kurz || item.beschreibung.lang || '').substring(0, 60) + '...'
                              : item.beschreibung.substring(0, 60) + '...'
                            }
                          </Typography>
                        )}
                      </Box>
                      <StatusChip 
                        isActive={currentTab?.key === 'fertigprodukte' ? item.aktiv : item.verfuegbar} 
                        productType={currentTab?.key === 'fertigprodukte' ? 'fertigprodukt' : 'rohstoff'} 
                      />
                  </Box>

                  {/* Info-Box - Mobile optimiert */}
                  <Box sx={{ 
                    display: 'grid', 
                    gridTemplateColumns: isMobile ? '1fr auto' : 'auto 1fr auto', 
                    gap: isMobile ? 1 : 2, 
                    alignItems: 'center',
                    bgcolor: 'grey.50',
                    p: isMobile ? 1 : 1.5,
                    borderRadius: 1,
                    mb: 2
                  }}>
                    {/* Gießformen: Füllmenge anzeigen */}
                    {currentTab?.key === 'giessformen' ? (
                      <>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flex: 1 }}>
                          <Typography variant="body2" color="text.secondary">
                            Füllmenge:
                          </Typography>
                          <Typography variant="h6" color="primary" sx={{ fontSize: '1.1rem' }}>
                            {item.volumenMl || 0} ml
                          </Typography>
                        </Box>
                        <Box sx={{ display: 'flex', gap: 0.5 }}>
                          <IconButton
                            size="small"
                            onClick={() => openInventurDialog(item, currentTab.key)}
                            sx={{ 
                              bgcolor: 'primary.main', 
                              color: 'white',
                              '&:hover': { bgcolor: 'primary.dark' },
                              minWidth: isMobile ? 36 : 40,
                              height: isMobile ? 36 : 40
                            }}
                          >
                            <EditIcon fontSize={isMobile ? "small" : "small"} />
                          </IconButton>
                          <IconButton
                            size="small"
                            onClick={() => openHistoryDialog(item, currentTab.key)}
                            sx={{ 
                              bgcolor: 'secondary.main', 
                              color: 'white',
                              '&:hover': { bgcolor: 'secondary.dark' },
                              minWidth: isMobile ? 36 : 40,
                              height: isMobile ? 36 : 40
                            }}
                          >
                            <HistoryIcon fontSize={isMobile ? "small" : "small"} />
                          </IconButton>
                        </Box>
                      </>
                    ) : (
                      /* Andere Tabs: Bestand anzeigen */
                      <>
                        {!isMobile && (
                          <Typography variant="body2" color="text.secondary">
                            Bestand:
                          </Typography>
                        )}
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          {isMobile && (
                            <Typography variant="body2" color="text.secondary" sx={{ mr: 1 }}>
                              Bestand:
                            </Typography>
                          )}
                          <Typography variant="h6" color="primary" sx={{ fontSize: '1.1rem' }}>
                            {formatBestandDisplay(item, typeof item.bestand === 'object' ? item.bestand?.menge : item.bestand, currentTab?.key)}
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            {isInfinitelyAvailable(item) ? '' : (typeof item.bestand === 'object' ? (item.bestand?.einheit || item.einheit) : item.einheit)}
                          </Typography>
                        </Box>
                        <Box sx={{ display: 'flex', gap: 0.5 }}>
                          {!isInfinitelyAvailable(item) && (
                            <>
                              <IconButton
                                size="small"
                                onClick={() => openInventurDialog(item, currentTab.key)}
                                sx={{ 
                                  bgcolor: 'primary.main', 
                                  color: 'white',
                                  '&:hover': { bgcolor: 'primary.dark' },
                                  minWidth: isMobile ? 36 : 40,
                                  height: isMobile ? 36 : 40
                                }}
                              >
                                <EditIcon fontSize={isMobile ? "small" : "small"} />
                              </IconButton>
                              <IconButton
                                size="small"
                                onClick={() => openHistoryDialog(item, currentTab.key)}
                                sx={{ 
                                  bgcolor: 'secondary.main', 
                                  color: 'white',
                                  '&:hover': { bgcolor: 'secondary.dark' },
                                  minWidth: isMobile ? 36 : 40,
                                  height: isMobile ? 36 : 40
                                }}
                              >
                                <HistoryIcon fontSize={isMobile ? "small" : "small"} />
                              </IconButton>
                            </>
                          )}
                          {isInfinitelyAvailable(item) && (
                            <Box sx={{ display: 'flex', alignItems: 'center', px: 2, py: 1, bgcolor: 'success.light', borderRadius: 1 }}>
                              <Typography variant="caption" color="success.dark" sx={{ fontWeight: 'bold' }}>
                                Unbegrenzt verfügbar
                              </Typography>
                            </Box>
                          )}
                        </Box>
                      </>
                    )}
                  </Box>

                  {/* Zusätzliche Infos in kompakter Form */}
                  <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1, fontSize: '0.875rem' }}>
                    {item.preis_pro_kg && item.preis_pro_kg > 0 && (
                      <Box>
                        <Typography variant="body2" color="text.secondary">
                          Preis/kg: <strong>{item.preis_pro_kg.toFixed(2)}€</strong>
                        </Typography>
                      </Box>
                    )}
                    {item.preis_pro_ml && item.preis_pro_ml > 0 && (
                      <Box>
                        <Typography variant="body2" color="text.secondary">
                          Preis/ml: <strong>{item.preis_pro_ml.toFixed(2)}€</strong>
                        </Typography>
                      </Box>
                    )}
                    {item.preis_pro_stueck && item.preis_pro_stueck > 0 && (
                      <Box>
                        <Typography variant="body2" color="text.secondary">
                          Preis/Stk: <strong>{item.preis_pro_stueck.toFixed(2)}€</strong>
                        </Typography>
                      </Box>
                    )}
                    {item.mindestbestand && item.mindestbestand > 0 && (
                      <Box>
                        <Typography variant="body2" color="text.secondary">
                          Min-Bestand: <strong>{item.mindestbestand}</strong>
                        </Typography>
                      </Box>
                    )}
                  </Box>
                </CardContent>
              </Card>
              );
            })
          )}
        </Stack>
      ) : (
        // Desktop Table Layout
        <Paper>
          <TableContainer>
            <Table stickyHeader>
              <TableHead>
                <TableRow>
                  {currentTab.columns.map((column) => (
                    <TableCell
                      key={column.key}
                      sx={{ 
                        width: column.width,
                        fontWeight: 'bold',
                        backgroundColor: 'grey.50'
                      }}
                    >
                      {column.label}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {(loading || loadingRef.current.has(activeTab)) ? (
                  <TableRow>
                    <TableCell colSpan={currentTab.columns.length} align="center">
                      <Box sx={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', p: 3 }}>
                        <CircularProgress />
                        <Typography variant="caption" sx={{ mt: 1 }}>
                          Lade {currentTab.label}...
                        </Typography>
                      </Box>
                    </TableCell>
                  </TableRow>
                ) : currentData.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={currentTab.columns.length} align="center">
                      <Typography variant="body1" color="text.secondary" sx={{ p: 3 }}>
                        {searchTerm ? 
                          `Keine ${currentTab.label} gefunden, die "${searchTerm}" entsprechen.` :
                          `Keine ${currentTab.label} vorhanden.`
                        }
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  currentData.map((item, index) => (
                    <TableRow
                      key={item._id || index}
                      hover
                      sx={{ 
                        '&:hover': { backgroundColor: 'grey.50' },
                        opacity: (currentTab.key === 'fertigprodukte' && !item.aktiv) || 
                                (currentTab.key !== 'fertigprodukte' && !item.verfuegbar) ? 0.6 : 1
                      }}
                    >
                      {currentTab.columns.map((column) => (
                        <TableCell key={column.key}>
                          {renderCell(item, column)}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      )}

      {/* Footer Info */}
      {!loading && currentData.length > 0 && (
        <Box sx={{ 
          mt: 2, 
          display: 'flex', 
          flexDirection: isMobile ? 'column' : 'row',
          justifyContent: 'space-between', 
          alignItems: isMobile ? 'flex-start' : 'center',
          gap: isMobile ? 1 : 0
        }}>
          <Typography variant="body2" color="text.secondary">
            {searchTerm ? 
              `${currentData.length} von ${currentTabData.length} ${currentTab.label} angezeigt` :
              `${currentData.length} ${showInactiveItems ? 'inaktive' : 'aktive'} ${currentTab.label} angezeigt`
            }
          </Typography>
          
          {currentTab.key === 'fertigprodukte' && (
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              <Chip
                icon={<CheckCircleIcon />}
                label={`Gesamt aktiv: ${data[currentTab.key]?.filter(item => item.aktiv).length || 0}`}
                color="success"
                size="small"
                variant="outlined"
              />
              <Chip
                icon={<CancelIcon />}
                label={`Gesamt inaktiv: ${data[currentTab.key]?.filter(item => !item.aktiv).length || 0}`}
                color="error"
                size="small"
                variant="outlined"
              />
            </Box>
          )}
        </Box>
      )}
      
      {/* Inventur Dialog */}
      <Dialog 
        open={inventurDialog} 
        onClose={() => setInventurDialog(false)}
        maxWidth="md"
        fullWidth
        fullScreen={isMobile}
        PaperProps={{
          sx: isMobile ? { 
            margin: 0, 
            maxHeight: '100vh',
            borderRadius: 0 
          } : {}
        }}
      >
        {isMobile && (
          <AppBar sx={{ position: 'relative' }}>
            <Toolbar>
              <IconButton
                edge="start"
                color="inherit"
                onClick={() => setInventurDialog(false)}
                aria-label="close"
              >
                <CloseIcon />
              </IconButton>
              <Typography sx={{ ml: 2, flex: 1 }} variant="h6" component="div">
                Inventur: {inventurForm.produktDetails?.name}
              </Typography>
              
              {(() => {
                const validation = validateRohstoffVerfuegbarkeit();
                const isFormValid = inventurForm.neuerBestand && 
                                   inventurForm.neuerBestand !== formatNumberForInput(inventurForm.aktuellerBestand);
                const canSave = isFormValid && validation.isValid && !saving;
                
                return (
                  <Button 
                    autoFocus 
                    color="inherit" 
                    onClick={saveInventur}
                    disabled={!canSave}
                  >
                    {saving ? <CircularProgress size={20} /> : 
                     !validation.isValid ? 'Rohstoffe fehlen' : 
                     'Speichern'}
                  </Button>
                );
              })()}
            </Toolbar>
          </AppBar>
        )}
        
        {!isMobile && (
          <DialogTitle>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <EditIcon />
              Inventur für {inventurForm.produktDetails?.name}
            </Box>
          </DialogTitle>
        )}
        
        <DialogContent sx={{ p: isMobile ? 2 : 3 }}>
          <Stack spacing={3} sx={{ mt: 1 }}>
            {/* Produktinformationen */}
            <Card variant="outlined">
              <CardContent sx={{ p: isMobile ? 2 : 3 }}>
                <Typography variant="h6" gutterBottom color="primary">
                  📋 Produktinformationen
                </Typography>
                
                <Stack spacing={2}>
                  <Box sx={{ 
                    display: 'grid', 
                    gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, 
                    gap: 2 
                  }}>
                    <Box>
                      <Typography variant="body2" color="text.secondary">
                        Produktname:
                      </Typography>
                      <Typography variant="body1" fontWeight="bold">
                        {inventurForm.produktDetails?.name || '-'}
                      </Typography>
                    </Box>
                    
                    <Box>
                      <Typography variant="body2" color="text.secondary">
                        Status:
                      </Typography>
                      <StatusChip 
                        isActive={inventurForm.produktDetails?.verfuegbar} 
                        productType={inventurForm.typ === 'fertigprodukt' ? 'fertigprodukt' : 'rohstoff'} 
                      />
                    </Box>
                  </Box>

                  {inventurForm.produktDetails?.beschreibung && (
                    <Box>
                      <Typography variant="body2" color="text.secondary">
                        Beschreibung:
                      </Typography>
                      <Typography variant="body1">
                        {typeof inventurForm.produktDetails.beschreibung === 'object' 
                          ? (inventurForm.produktDetails.beschreibung.kurz || inventurForm.produktDetails.beschreibung.lang || '-')
                          : inventurForm.produktDetails.beschreibung
                        }
                      </Typography>
                    </Box>
                  )}

                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' }, gap: 2 }}>
                    <Box>
                      <Typography variant="body2" color="text.secondary">
                        Preis:
                      </Typography>
                      <Typography variant="body1" fontWeight="bold" color="success.main">
                        €{inventurForm.produktDetails?.preis?.toFixed(2) || '0.00'}
                      </Typography>
                    </Box>
                    
                    <Box>
                      <Typography variant="body2" color="text.secondary">
                        Mindestbestand:
                      </Typography>
                      <Typography variant="body1">
                        {inventurForm.produktDetails?.mindestbestand || 0} {inventurForm.einheit}
                      </Typography>
                    </Box>
                    
                    <Box>
                      <Typography variant="body2" color="text.secondary">
                        Maßeinheit:
                      </Typography>
                      <Chip 
                        label={inventurForm.einheit} 
                        color="info" 
                        size="small" 
                        variant="outlined"
                      />
                    </Box>
                  </Box>

                  {/* Zusätzliche Produktspezifische Informationen */}
                  {inventurForm.typ === 'fertigprodukt' && inventurForm.produktDetails?.zusatzinfo && (
                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' }, gap: 2 }}>
                      {inventurForm.produktDetails.zusatzinfo.seife && (
                        <Box>
                          <Typography variant="body2" color="text.secondary">Seife:</Typography>
                          <Typography variant="body1">{inventurForm.produktDetails.zusatzinfo.seife}</Typography>
                        </Box>
                      )}
                      {inventurForm.produktDetails.zusatzinfo.aroma && (
                        <Box>
                          <Typography variant="body2" color="text.secondary">Aroma:</Typography>
                          <Typography variant="body1">{inventurForm.produktDetails.zusatzinfo.aroma}</Typography>
                        </Box>
                      )}
                      {inventurForm.produktDetails.zusatzinfo.gramm && (
                        <Box>
                          <Typography variant="body2" color="text.secondary">Gewicht:</Typography>
                          <Typography variant="body1">{inventurForm.produktDetails.zusatzinfo.gramm}g</Typography>
                        </Box>
                      )}
                    </Box>
                  )}
                </Stack>
              </CardContent>
            </Card>

            {/* Bestandsinformationen */}
            <Card variant="outlined">
              <CardContent>
                <Typography variant="h6" gutterBottom color="warning.main">
                  📦 Bestandsinformationen
                </Typography>
                
                <Alert 
                  severity={inventurForm.aktuellerBestand <= (inventurForm.produktDetails?.mindestbestand || 0) ? "warning" : "info"}
                  sx={{ mb: 2 }}
                >
                  <Typography variant="body1">
                    <strong>Aktueller Bestand:</strong> {inventurForm.aktuellerBestand} {inventurForm.einheit}
                  </Typography>
                  {inventurForm.aktuellerBestand <= (inventurForm.produktDetails?.mindestbestand || 0) && (
                    <Typography variant="body2" sx={{ mt: 1 }}>
                      ⚠️ Bestand ist unter dem Mindestbestand von {inventurForm.produktDetails?.mindestbestand || 0} {inventurForm.einheit}
                    </Typography>
                  )}
                </Alert>

                <TextField
                  label={`Neuer Bestand (${inventurForm.einheit})`}
                  type="number"
                  fullWidth
                  value={inventurForm.neuerBestand}
                  onChange={(e) => setInventurForm({
                    ...inventurForm,
                    neuerBestand: e.target.value
                  })}
                  onFocus={(e) => {
                    // Feld beim ersten Klick leeren für einfache Eingabe
                    if (inventurForm.neuerBestand === formatNumberForInput(inventurForm.aktuellerBestand)) {
                      setInventurForm({
                        ...inventurForm,
                        neuerBestand: ''
                      });
                    }
                    e.target.select(); // Text markieren falls vorhanden
                  }}
                  inputProps={{ 
                    min: 0, 
                    step: inventurForm.typ === 'fertigprodukt' || inventurForm.typ === 'verpackungen' ? 1 : 0.1 
                  }}
                  InputProps={{
                    endAdornment: (
                      <InputAdornment position="end">
                        <Chip label={inventurForm.einheit} size="small" />
                      </InputAdornment>
                    ),
                  }}
                  helperText={`Geben Sie den korrekten Bestand in ${inventurForm.einheit} ein`}
                />

                {inventurForm.typ === 'fertigprodukt' && DIREKT_GEBUCHTE_KATEGORIEN.includes(inventurForm.produktDetails?.kategorie) && (
                  <Alert severity="info" sx={{ mb: 2 }}>
                    Für dieses Produkt gibt es keine Rohstoff-Verrechnung – der Bestand wird direkt gebucht und erscheint
                    sofort im Shop und im WhatsApp-/Meta-Katalog.
                  </Alert>
                )}

                {/* Rohstoff-Informationen für Fertigprodukte / Gießwerkstoff-Informationen für Werkstücke */}
                {inventurForm.typ === 'fertigprodukt' && !DIREKT_GEBUCHTE_KATEGORIEN.includes(inventurForm.produktDetails?.kategorie) && (
                  <Card variant="outlined" sx={{ mb: 2, backgroundColor: 'action.hover' }}>
                    <CardContent>
                      {/* Seife: Rohstoff-Informationen */}
                      {inventurForm.produktDetails?.kategorie !== 'werkstuck' && rohstoffInfo && (
                        <>
                          <Typography variant="h6" gutterBottom color="info.main">
                            🧪 Automatische Rohstoff-Subtraktion
                          </Typography>
                          
                          <Box>
                            <Stack spacing={1.5}>
                              {rohstoffInfo.rohstoffe.map((rohstoff, index) => {
                                // Dynamische Berechnung basierend auf eingegebener Menge
                                const neueAnzahl = parseFloat(inventurForm.neuerBestand) || 0;
                                const buchungsAnzahl = neueAnzahl - inventurForm.aktuellerBestand;
                                const benoetigt = buchungsAnzahl > 0 ? rohstoff.proStueck * buchungsAnzahl : 0;
                                const verfuegbar = rohstoff.verfuegbar;
                                
                                // Prüfung auf unbegrenzte Materialien (Wasser, etc.)
                                const istUnbegrenzt = rohstoff.unbegrenzterVorrat === true || 
                                                     rohstoff.name?.toLowerCase().includes('wasser') ||
                                                     rohstoff.name?.toLowerCase().includes('leitungswasser');
                                                     
                                const ausreichendFuerBuchung = istUnbegrenzt ? true : benoetigt <= verfuegbar;
                                const verbleibt = istUnbegrenzt ? '∞' : (verfuegbar - benoetigt);
                                
                                return (
                                  <Box 
                                    key={index}
                                    sx={{ 
                                      p: 1.5, 
                                      border: '2px solid', 
                                      borderColor: ausreichendFuerBuchung ? 'success.main' : 'error.main',
                                      borderRadius: 1,
                                      backgroundColor: ausreichendFuerBuchung ? 'rgba(46, 125, 50, 0.08)' : 'rgba(211, 47, 47, 0.12)'
                                    }}
                                  >
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                      <Typography variant="body1" fontWeight="bold">
                                        {rohstoff.name}
                                      </Typography>
                                      <Chip 
                                        label={ausreichendFuerBuchung ? 'OK' : 'NICHT GENUG'} 
                                        color={ausreichendFuerBuchung ? 'success' : 'error'} 
                                        size="small" 
                                      />
                                    </Box>
                                    
                                    <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 1, mt: 1 }}>
                                      <Box>
                                        <Typography variant="caption" color="text.secondary">
                                          Pro Stück:
                                        </Typography>
                                        <Typography variant="body2">
                                          {rohstoff.proStueck} {rohstoff.einheit}
                                        </Typography>
                                      </Box>
                                      
                                      <Box>
                                        <Typography variant="caption" color="text.secondary">
                                          Benötigt:
                                        </Typography>
                                        <Typography variant="body2" fontWeight="bold" color={benoetigt > 0 ? 'warning.main' : 'text.primary'}>
                                          {benoetigt > 0 ? `${benoetigt} ${rohstoff.einheit}` : '0'}
                                        </Typography>
                                      </Box>
                                      
                                      <Box>
                                        <Typography variant="caption" color="text.secondary">
                                          Verfügbar:
                                        </Typography>
                                        <Typography variant="body2">
                                          {istUnbegrenzt ? '∞' : verfuegbar} {istUnbegrenzt ? '' : rohstoff.einheit}
                                        </Typography>
                                      </Box>
                                      
                                      <Box>
                                        <Typography variant="caption" color="text.secondary">
                                          Verbleibt:
                                        </Typography>
                                        <Typography 
                                          variant="body2" 
                                          fontWeight="bold"
                                          color={
                                            istUnbegrenzt ? 'success.main' :
                                            verbleibt < 0 ? 'error.main' : 
                                            verbleibt < rohstoff.proStueck * 2 ? 'warning.main' : 
                                            'success.main'
                                          }
                                        >
                                          {istUnbegrenzt ? '∞' : verbleibt} {istUnbegrenzt ? '' : rohstoff.einheit}
                                        </Typography>
                                      </Box>
                                    </Box>
                                    
                                    {!ausreichendFuerBuchung && !istUnbegrenzt && (
                                      <Alert severity="error" sx={{ mt: 1 }}>
                                        <Typography variant="body2">
                                          <strong>Fehlen {benoetigt - verfuegbar} {rohstoff.einheit}</strong>
                                        </Typography>
                                      </Alert>
                                    )}
                                    
                                    {istUnbegrenzt && benoetigt > 0 && (
                                      <Alert severity="info" sx={{ mt: 1 }}>
                                        <Typography variant="body2">
                                          <strong>Unbegrenzte Ressource</strong> - Verbrauch wird nur dokumentiert
                                        </Typography>
                                      </Alert>
                                    )}
                                    
                                    {ausreichendFuerBuchung && !istUnbegrenzt && verbleibt >= 0 && verbleibt < rohstoff.proStueck * 2 && benoetigt > 0 && (
                                      <Alert severity="warning" sx={{ mt: 1 }}>
                                        <Typography variant="body2">
                                          Kritischer Bestand nach Buchung!
                                        </Typography>
                                      </Alert>
                                    )}
                                  </Box>
                                );
                              })}
                            </Stack>
                            
                            {rohstoffInfo.verfuegbarkeit.warnungen.length > 0 && (
                              <Alert severity="warning" sx={{ mt: 2 }}>
                                <Typography variant="body2" fontWeight="bold" gutterBottom>
                                  ⚠️ Rohstoff-Warnungen:
                                </Typography>
                                {rohstoffInfo.verfuegbarkeit.warnungen.map((warnung, index) => (
                                  <Typography key={index} variant="body2" sx={{ ml: 1 }}>
                                    • {warnung}
                                  </Typography>
                                ))}
                              </Alert>
                            )}
                            
                            <Box sx={{ mt: 2, p: 1, backgroundColor: 'info.light', borderRadius: 1 }}>
                              <Typography variant="body2" fontWeight="bold" color="info.main">
                                🎯 Maximale Produktion gesamt: {rohstoffInfo.maxProduktionGesamt} Stück
                              </Typography>
                            </Box>
                          </Box>
                        </>
                      )}
                      
                      {/* Werkstück: Gießwerkstoff-Informationen */}
                      {inventurForm.produktDetails?.kategorie === 'werkstuck' && giesswerkstoffInfo && (
                        <>
                          <Typography variant="h6" gutterBottom color="secondary.main">
                            🎨 Automatische Gießwerkstoff-Subtraktion
                          </Typography>
                          
                          <Box>
                            <Stack spacing={1.5}>
                              {giesswerkstoffInfo.giesswerkstoff.map((giesswerkstoff, index) => {
                                // Dynamische Berechnung basierend auf eingegebener Menge
                                const neueAnzahl = parseFloat(inventurForm.neuerBestand) || 0;
                                const buchungsAnzahl = neueAnzahl - inventurForm.aktuellerBestand;
                                const benoetigt = buchungsAnzahl > 0 ? giesswerkstoff.proStueck * buchungsAnzahl : 0;
                                const verfuegbar = giesswerkstoff.verfuegbar;
                                
                                // Prüfung auf unbegrenzte Materialien (Wasser, etc.)
                                const istUnbegrenzt = giesswerkstoff.unbegrenzterVorrat === true || 
                                                     giesswerkstoff.name?.toLowerCase().includes('wasser') ||
                                                     giesswerkstoff.name?.toLowerCase().includes('leitungswasser');
                                                     
                                const ausreichendFuerBuchung = istUnbegrenzt ? true : benoetigt <= verfuegbar;
                                const verbleibt = istUnbegrenzt ? '∞' : (verfuegbar - benoetigt);
                                
                                return (
                                  <Box 
                                    key={index}
                                    sx={{ 
                                      p: 1.5, 
                                      border: '2px solid', 
                                      borderColor: ausreichendFuerBuchung ? 'success.main' : 'error.main',
                                      borderRadius: 1,
                                      backgroundColor: ausreichendFuerBuchung ? 'rgba(46, 125, 50, 0.08)' : 'rgba(211, 47, 47, 0.12)'
                                    }}
                                  >
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                        <Typography variant="body1" fontWeight="bold">
                                          {giesswerkstoff.name}
                                        </Typography>
                                        <Chip 
                                          label={giesswerkstoff.typ === 'zusatzmaterial' ? 'Zusatz' : 'Haupt'} 
                                          size="small" 
                                          color={giesswerkstoff.typ === 'zusatzmaterial' ? 'info' : 'primary'}
                                        />
                                      </Box>
                                      <Chip 
                                        label={ausreichendFuerBuchung ? 'OK' : 'NICHT GENUG'} 
                                        color={ausreichendFuerBuchung ? 'success' : 'error'} 
                                        size="small" 
                                      />
                                    </Box>
                                    
                                    <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 1, mt: 1 }}>
                                      <Box>
                                        <Typography variant="caption" color="text.secondary">
                                          Pro Stück:
                                        </Typography>
                                        <Typography variant="body2">
                                          {giesswerkstoff.proStueck.toFixed(1)} {giesswerkstoff.einheit}
                                        </Typography>
                                      </Box>
                                      
                                      <Box>
                                        <Typography variant="caption" color="text.secondary">
                                          Benötigt:
                                        </Typography>
                                        <Typography variant="body2" fontWeight="bold" color={benoetigt > 0 ? 'warning.main' : 'text.primary'}>
                                          {benoetigt > 0 ? `${benoetigt.toFixed(1)} ${giesswerkstoff.einheit}` : '0'}
                                        </Typography>
                                      </Box>
                                      
                                      <Box>
                                        <Typography variant="caption" color="text.secondary">
                                          Verfügbar:
                                        </Typography>
                                        <Typography variant="body2">
                                          {istUnbegrenzt ? '∞' : verfuegbar.toFixed(1)} {istUnbegrenzt ? '' : giesswerkstoff.einheit}
                                        </Typography>
                                      </Box>
                                      
                                      <Box>
                                        <Typography variant="caption" color="text.secondary">
                                          Verbleibt:
                                        </Typography>
                                        <Typography 
                                          variant="body2" 
                                          fontWeight="bold"
                                          color={
                                            istUnbegrenzt ? 'success.main' :
                                            verbleibt < 0 ? 'error.main' : 
                                            verbleibt < giesswerkstoff.proStueck * 2 ? 'warning.main' : 
                                            'success.main'
                                          }
                                        >
                                          {istUnbegrenzt ? '∞' : verbleibt.toFixed(1)} {istUnbegrenzt ? '' : giesswerkstoff.einheit}
                                        </Typography>
                                      </Box>
                                    </Box>
                                    
                                    {/* Berechnungsdetails anzeigen */}
                                    {giesswerkstoff.berechnungsDetails && (
                                      <Box sx={{ mt: 1, p: 1, bgcolor: 'grey.100', borderRadius: 0.5 }}>
                                        <Typography variant="caption" color="text.secondary">
                                          📊 Berechnung: {giesswerkstoff.berechnungsDetails.fuellvolumenMl}ml × {giesswerkstoff.berechnungsDetails.berechnungsFaktor || giesswerkstoff.berechnungsDetails.faktor} × (1 + {giesswerkstoff.berechnungsDetails.schwundProzent}%)
                                          {giesswerkstoff.berechnungsDetails.giessform && ` | Form: ${giesswerkstoff.berechnungsDetails.giessform}`}
                                        </Typography>
                                      </Box>
                                    )}
                                    
                                    {!ausreichendFuerBuchung && !istUnbegrenzt && (
                                      <Alert severity="error" sx={{ mt: 1 }}>
                                        <Typography variant="body2">
                                          <strong>Fehlen {(benoetigt - verfuegbar).toFixed(1)} {giesswerkstoff.einheit}</strong>
                                        </Typography>
                                      </Alert>
                                    )}
                                    
                                    {istUnbegrenzt && benoetigt > 0 && (
                                      <Alert severity="info" sx={{ mt: 1 }}>
                                        <Typography variant="body2">
                                          <strong>Unbegrenzte Ressource</strong> - Verbrauch wird nur dokumentiert
                                        </Typography>
                                      </Alert>
                                    )}
                                    
                                    {ausreichendFuerBuchung && !istUnbegrenzt && verbleibt >= 0 && verbleibt < giesswerkstoff.proStueck * 2 && benoetigt > 0 && (
                                      <Alert severity="warning" sx={{ mt: 1 }}>
                                        <Typography variant="body2">
                                          Kritischer Bestand nach Buchung!
                                        </Typography>
                                      </Alert>
                                    )}
                                  </Box>
                                );
                              })}
                            </Stack>
                            
                            {giesswerkstoffInfo.verfuegbarkeit.warnungen.length > 0 && (
                              <Alert severity="warning" sx={{ mt: 2 }}>
                                <Typography variant="body2" fontWeight="bold" gutterBottom>
                                  ⚠️ Gießwerkstoff-Warnungen:
                                </Typography>
                                {giesswerkstoffInfo.verfuegbarkeit.warnungen.map((warnung, index) => (
                                  <Typography key={index} variant="body2" sx={{ ml: 1 }}>
                                    • {warnung.material}: {warnung.error || `${warnung.fehlend} fehlen (benötigt: ${warnung.benoetigt}, verfügbar: ${warnung.verfuegbar})`}
                                  </Typography>
                                ))}
                              </Alert>
                            )}
                          </Box>
                        </>
                      )}
                      
                      {/* Fallback: Keine Informationen verfügbar */}
                      {inventurForm.typ === 'fertigprodukt' && !rohstoffInfo && !giesswerkstoffInfo && (
                        <Alert severity="warning">
                          <Typography variant="body2">
                            {inventurForm.produktDetails?.kategorie === 'werkstuck' 
                              ? 'Gießwerkstoff-Informationen konnten nicht geladen werden.'
                              : 'Rohstoff-Informationen konnten nicht geladen werden.'
                            }
                          </Typography>
                        </Alert>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Änderungsvorschau */}
                {inventurForm.neuerBestand && parseFloat(inventurForm.neuerBestand) !== inventurForm.aktuellerBestand && (
                  <Box sx={{ mt: 2, p: 2, bgcolor: 'grey.50', borderRadius: 1 }}>
                    <Typography variant="body2" gutterBottom>
                      📊 Bestandsänderung:
                    </Typography>
                    <Stack direction="row" spacing={2} alignItems="center">
                      <Typography variant="body1">
                        {inventurForm.aktuellerBestand} {inventurForm.einheit}
                      </Typography>
                      <Typography variant="body1">→</Typography>
                      <Typography variant="body1" fontWeight="bold">
                        {inventurForm.neuerBestand} {inventurForm.einheit}
                      </Typography>
                      <Chip
                        label={`${parseFloat(inventurForm.neuerBestand) - inventurForm.aktuellerBestand > 0 ? '+' : ''}${(parseFloat(inventurForm.neuerBestand) - inventurForm.aktuellerBestand).toFixed(1)} ${inventurForm.einheit}`}
                        color={parseFloat(inventurForm.neuerBestand) - inventurForm.aktuellerBestand > 0 ? 'success' : 'error'}
                        size="small"
                      />
                    </Stack>
                  </Box>
                )}
              </CardContent>
            </Card>
            
            {/* Notizen */}
            <TextField
              label="Notizen zur Inventur"
              multiline
              rows={3}
              fullWidth
              value={inventurForm.notizen}
              onChange={(e) => setInventurForm({
                ...inventurForm,
                notizen: e.target.value
              })}
              placeholder="Grund für Bestandsänderung, Bemerkungen, etc..."
              helperText="Optional: Dokumentieren Sie den Grund für diese Bestandsänderung"
            />
          </Stack>
        </DialogContent>
        {!isMobile && (
          <DialogActions sx={{ p: 3 }}>
            <Button 
              onClick={() => setInventurDialog(false)} 
              startIcon={<CloseIcon />}
              size="large"
            >
              Abbrechen
            </Button>
            
            {(() => {
              const validation = validateRohstoffVerfuegbarkeit();
              const isFormValid = inventurForm.neuerBestand && 
                                 inventurForm.neuerBestand !== formatNumberForInput(inventurForm.aktuellerBestand);
              const canSave = isFormValid && validation.isValid && !saving;
              
              return (
                <Button 
                  onClick={saveInventur} 
                  variant="contained" 
                  startIcon={saving ? <CircularProgress size={20} color="inherit" /> : <SaveIcon />}
                  disabled={!canSave}
                  size="large"
                  color={validation.isValid ? 'primary' : 'error'}
                >
                  {saving ? 'Speichern...' : 
                   !validation.isValid ? 'Nicht genügend Rohstoffe' : 
                   'Inventur speichern'}
                </Button>
              );
            })()}
          </DialogActions>
        )}
      </Dialog>

      {/* Historie Dialog */}
      <Dialog 
        open={historyDialog} 
        onClose={() => setHistoryDialog(false)}
        maxWidth="md"
        fullWidth
        fullScreen={isMobile}
        PaperProps={{
          sx: isMobile ? { 
            margin: 0, 
            maxHeight: '100vh',
            borderRadius: 0 
          } : {}
        }}
      >
        {isMobile && (
          <AppBar sx={{ position: 'relative' }}>
            <Toolbar>
              <IconButton
                edge="start"
                color="inherit"
                onClick={() => setHistoryDialog(false)}
                aria-label="close"
              >
                <CloseIcon />
              </IconButton>
              <Typography sx={{ ml: 2, flex: 1 }} variant="h6" component="div">
                Historie: {selectedItem?.bezeichnung || selectedItem?.name}
              </Typography>
            </Toolbar>
          </AppBar>
        )}
        
        {!isMobile && (
          <DialogTitle>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <HistoryIcon />
              Bestandshistorie für {selectedItem?.bezeichnung || selectedItem?.name}
            </Box>
          </DialogTitle>
        )}
        <DialogContent sx={{ p: isMobile ? 2 : 3 }}>
          {historyLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
              <CircularProgress />
            </Box>
          ) : historie.length === 0 ? (
            <Alert severity="info">
              Keine Bestandsbewegungen gefunden.
            </Alert>
          ) : isMobile ? (
            // Mobile Card Layout für Historie
            <Stack spacing={2}>
              {historie.map((entry, index) => (
                <Card key={index} variant="outlined">
                  <CardContent sx={{ p: 2 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
                      <Typography variant="body2" color="text.secondary">
                        {new Date(entry.datum).toLocaleDateString('de-DE', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </Typography>
                      <Chip
                        label={entry.aktion}
                        size="small"
                        color="primary"
                      />
                    </Box>
                    
                    <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 2, mb: 2 }}>
                      <Box>
                        <Typography variant="body2" color="text.secondary">Vorher:</Typography>
                        <Typography variant="body1" fontWeight="bold">{entry.vorherBestand || 0}</Typography>
                      </Box>
                      <Box>
                        <Typography variant="body2" color="text.secondary">Nachher:</Typography>
                        <Typography variant="body1" fontWeight="bold">{entry.nachherBestand || 0}</Typography>
                      </Box>
                      <Box>
                        <Typography variant="body2" color="text.secondary">Änderung:</Typography>
                        <Typography 
                          variant="body1" 
                          fontWeight="bold"
                          color={entry.aenderung >= 0 ? 'success.main' : 'error.main'}
                        >
                          {entry.aenderung >= 0 ? '+' : ''}{entry.aenderung}
                        </Typography>
                      </Box>
                    </Box>
                    
                    {entry.notizen && (
                      <Box>
                        <Typography variant="body2" color="text.secondary">Notizen:</Typography>
                        <Typography variant="body2">{entry.notizen}</Typography>
                      </Box>
                    )}
                  </CardContent>
                </Card>
              ))}
            </Stack>
          ) : (
            // Desktop Table Layout für Historie
            <TableContainer component={Paper} sx={{ mt: 1 }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Datum</TableCell>
                    <TableCell>Aktion</TableCell>
                    <TableCell align="right">Vorher</TableCell>
                    <TableCell align="right">Nachher</TableCell>
                    <TableCell align="right">Änderung</TableCell>
                    <TableCell>Notizen</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {historie.map((entry, index) => (
                    <TableRow key={index}>
                      <TableCell>
                        {new Date(entry.datum).toLocaleDateString('de-DE', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </TableCell>
                      <TableCell>{entry.aktion}</TableCell>
                      <TableCell align="right">{entry.vorherBestand}</TableCell>
                      <TableCell align="right">{entry.nachherBestand}</TableCell>
                      <TableCell align="right">
                        <Chip
                          label={`${entry.aenderung > 0 ? '+' : ''}${entry.aenderung}`}
                          color={entry.aenderung > 0 ? 'success' : 'error'}
                          size="small"
                        />
                      </TableCell>
                      <TableCell>{entry.notizen || '-'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </DialogContent>
        {!isMobile && (
          <DialogActions>
            <Button onClick={() => setHistoryDialog(false)}>
              Schließen
            </Button>
          </DialogActions>
        )}
      </Dialog>
    </Container>
  );
};

export default AdminLager;