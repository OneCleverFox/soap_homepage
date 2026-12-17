import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
	Alert,
	Box,
	Button,
	Card,
	CardContent,
	Checkbox,
	Chip,
	CircularProgress,
	Container,
	Dialog,
	DialogActions,
	DialogContent,
	DialogTitle,
	Divider,
	FormControlLabel,
	Grid,
	IconButton,
	MenuItem,
	Paper,
	Stack,
	Switch,
	Table,
	TableBody,
	TableCell,
	TableContainer,
	TableHead,
	TablePagination,
	TableRow,
	TextField,
	Tooltip,
	Typography
} from '@mui/material';
import {
	Add as AddIcon,
	AutoAwesome as AutoAwesomeIcon,
	Delete as DeleteIcon,
	Download as DownloadIcon,
	Edit as EditIcon,
	Image as ImageIcon,
	PictureAsPdf as PictureAsPdfIcon,
	Refresh as RefreshIcon,
	RemoveRedEye as RemoveRedEyeIcon,
	Save as SaveIcon,
	Search as SearchIcon,
	UploadFile as UploadFileIcon
} from '@mui/icons-material';
import toast from 'react-hot-toast';
import api from '../services/api';

const FORM_INITIAL_STATE = {
	datum: new Date().toISOString().slice(0, 10),
	typ: 'einkauf',
	beschreibung: '',
	betrag: '',
	steuerKategorie: 'rohstoffe',
	steuerAbzug: '',
	fahrtAbzugBestaetigt: false,
	einnahmeZahlstatus: 'ungeprueft',
	einnahmeEigenstaendig: false,
	referenznummer: '',
	steuerlaufnummer: '',
	rechnungsteller: '',
	bankdaten: '',
	notizen: '',
	quelle: 'einzeln',
	image_url: null,
	dokument_url: null,
	positionen: []
};

const newFahrtForm = () => ({
	datum: new Date().toISOString().slice(0, 10),
	start: '',
	ziel: '',
	anlass: '',
	kilometer: '',
	bestaetigt: false
});

const fahrtbetrag = (value) => {
	const distance = String(value).replace(',', '.');
	if (!/^\d{1,6}([.]\d{1,2})?$/.test(distance)) return null;
	const [whole, fraction = ''] = distance.split('.');
	const hundredths = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
	return Math.round(hundredths * 30 / 100) / 100;
};

const newStromForm = () => ({
	datum: '',
	geraet: '',
	von: '',
	bis: '',
	methode: 'messung',
	verbrauch: '',
	stunden: '',
	leistung: '',
	preis: '',
	beleg: ''
});

const geschaetzterVerbrauch = (stunden, leistung) => {
	const hours = String(stunden).replace(',', '.');
	const watts = String(leistung).replace(',', '.');
	if (!/^\d{1,6}([.]\d{1,2})?$/.test(hours) || !/^\d{1,5}([.]\d{1,2})?$/.test(watts) || Number(hours) <= 0 || Number(watts) <= 0) return null;
	const scaled = (value) => {
		const [whole, fraction = ''] = value.split('.');
		return BigInt(whole + fraction.padEnd(2, '0'));
	};
	const consumption = (scaled(hours) * scaled(watts) + 500n) / 1000n;
	return consumption > 0n && consumption <= 9999999999n ? Number(consumption) / 10000 : null;
};

const strombetrag = (verbrauch, preis) => {
	const consumption = String(verbrauch).replace(',', '.');
	const rate = String(preis).replace(',', '.');
	if (!/^\d{1,6}([.]\d{1,4})?$/.test(consumption) || !/^\d{1,3}([.]\d{1,6})?$/.test(rate) ||
		Number(consumption) <= 0 || Number(rate) <= 0) return null;
	const scaled = (value, precision) => {
		const [whole, fraction = ''] = value.split('.');
		return BigInt(whole + fraction.padEnd(precision, '0'));
	};
	return Number((scaled(consumption, 4) * scaled(rate, 6) + 50000000n) / 100000000n) / 100;
};
const TRANSACTION_TYPES = [
	{ value: 'einnahme', label: 'Einnahme' },
	{ value: 'einkauf', label: 'Einkauf' },
	{ value: 'material', label: 'Material' },
	{ value: 'arbeit', label: 'Arbeit' },
	{ value: 'sonstiges', label: 'Sonstiges' }
];

const categoryColor = (id, categories) => {
	const index = id === 'einnahme' ? 0 : categories.findIndex((category) => category.id === id) + 1;
	if (index <= 0 && id !== 'einnahme') return { bgcolor: '#eceff1', color: '#34444b' };
	const hue = Math.round(index * 360 / (categories.length + 1));
	return { bgcolor: `hsl(${hue}, 65%, 90%)`, color: `hsl(${hue}, 65%, 22%)` };
};

const formatCurrency = (amount) => {
	const value = Number(amount || 0);
	return new Intl.NumberFormat('de-DE', {
		style: 'currency',
		currency: 'EUR'
	}).format(value);
};

const formatDate = (value) => {
	if (!value) {
		return '-';
	}

	const date = new Date(value);
	if (Number.isNaN(date.getTime())) {
		return '-';
	}

	return date.toLocaleDateString('de-DE');
};

const shortId = (id) => (id ? String(id).slice(-8).toUpperCase() : '-');

const formatKilometers = (value) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(value);
const formatKwh = (value) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 4 }).format(value);
const listDescription = (entry) => entry.fahrt
	? `${entry.fahrt.anlass} (${formatKilometers(entry.fahrt.kilometer)} km)`
	: entry.strom ? `${entry.strom.geraet} (${formatKwh(entry.strom.verbrauch)} kWh${entry.strom.methode === 'berechnet' ? ', geschätzt' : ''})` : entry.beschreibung || 'Keine Beschreibung';
const listDescriptionContent = (entry) => entry.fahrt || entry.strom ? (
	<>
		<Box component="span" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{entry.fahrt ? entry.fahrt.anlass : entry.strom.geraet}</Box>
		<Box component="span" sx={{ flexShrink: 0 }}>&nbsp;({entry.fahrt ? `${formatKilometers(entry.fahrt.kilometer)} km` : `${formatKwh(entry.strom.verbrauch)} kWh${entry.strom.methode === 'berechnet' ? ', geschätzt' : ''}`})</Box>
	</>
) : listDescription(entry);

const toNumber = (value) => {
	const parsed = Number.parseFloat(String(value).replace(',', '.'));
	return Number.isFinite(parsed) ? parsed : 0;
};

const AdminGuV = () => {
	const fileInputRef = useRef(null);
	const requestRef = useRef(0);
	const summaryRequestRef = useRef(0);
	const filterRequestRef = useRef(0);

	const [guvRechnungen, setGuvRechnungen] = useState([]);
	const [invoiceStats, setInvoiceStats] = useState({
		paidIncome: 0,
		openReceivables: 0,
		openReceivablesCount: null,
		paidReceiptsCount: null,
		totalIncomeCount: null,
		totalExpenses: 0,
		breakEvenPoint: 0,
		pendingChecks: 0
	});
	const [formData, setFormData] = useState(FORM_INITIAL_STATE);
	const [pagination, setPagination] = useState({
		page: 0,
		rowsPerPage: 20,
		total: 0
	});
	const [filters, setFilters] = useState({
		geschaeftsjahr: '',
		kategorie: ''
	});
	const [filterOptions, setFilterOptions] = useState([]);
	const [filterError, setFilterError] = useState('');
	const [filtersLoading, setFiltersLoading] = useState(true);
	const [loading, setLoading] = useState({
		list: false,
		summary: false,
		save: false,
		analyze: false,
		delete: false,
		sequence: false
	});
	const [errors, setErrors] = useState({
		list: '',
		summary: '',
		form: '',
		analyze: ''
	});
	const [dialogOpen, setDialogOpen] = useState(false);
	const [categories, setCategories] = useState([]);
	const [categoryError, setCategoryError] = useState('');
	const [reportOpen, setReportOpen] = useState(false);
	const [reportLoading, setReportLoading] = useState(false);
	const [reportDownload, setReportDownload] = useState('');
	const [reportEntryLoading, setReportEntryLoading] = useState('');
	const [yearStatus, setYearStatus] = useState({ year: null, closed: false, closedAt: null });
	const [yearConfirmTarget, setYearConfirmTarget] = useState(null);
	const [yearSaving, setYearSaving] = useState(false);
	const yearClosed = Boolean(yearStatus.closed && yearStatus.year === filters.geschaeftsjahr);
	const [reportError, setReportError] = useState('');
	const [report, setReport] = useState(null);
	const [editingEntry, setEditingEntry] = useState(null);
	const [fahrtOpen, setFahrtOpen] = useState(false);
	const [editingFahrt, setEditingFahrt] = useState(null);
	const [fahrtForm, setFahrtForm] = useState(newFahrtForm);
	const [fahrtError, setFahrtError] = useState('');
	const [stromOpen, setStromOpen] = useState(false);
	const [editingStrom, setEditingStrom] = useState(null);
	const [stromForm, setStromForm] = useState(newStromForm);
	const [stromError, setStromError] = useState('');
	const [stromDatumManuell, setStromDatumManuell] = useState(false);
	const [stromBild, setStromBild] = useState(null);
	const [stromBildEntfernen, setStromBildEntfernen] = useState(false);
	const stromVerbrauch = stromForm.methode === 'berechnet' ? geschaetzterVerbrauch(stromForm.stunden, stromForm.leistung) : stromForm.verbrauch;
	const stromBetrag = strombetrag(stromVerbrauch, stromForm.preis);
	const [selectedFile, setSelectedFile] = useState(null);
	const [localPreview, setLocalPreview] = useState({
		imageUrl: '',
		pdfUrl: ''
	});
	const [viewer, setViewer] = useState({
		open: false,
		type: '',
		url: '',
		title: ''
	});

	useEffect(() => {
		api.get('/guv-rechnung/categories')
			.then((response) => {
				if (!response.data?.success || !Array.isArray(response.data.data)) throw new Error('Ungültige Kategorien.');
				setCategories(response.data.data);
			})
			.catch((error) => {
				console.error('Steuerkategorien konnten nicht geladen werden:', error);
				setCategoryError('Steuerkategorien konnten nicht geladen werden. Bitte Seite neu laden.');
			});
	}, []);

	// `silent` aktualisiert im Hintergrund: Die vorhandenen Werte bleiben sichtbar, es gibt keinen Ladezustand.
	const loadFilterOptions = useCallback(async (preferredYear, resetCategory = false, { silent = false } = {}) => {
		const request = ++filterRequestRef.current;
		try {
			if (!silent) setFiltersLoading(true);
			const response = await api.get('/guv-rechnung/filter-options');
			if (!response.data?.success || !Array.isArray(response.data.data)) throw new Error('Ungültige Filterdaten.');
			if (filterRequestRef.current !== request) return;
			const options = response.data.data;
			setFilterOptions(options);
			setFilterError('');
			setFilters((prev) => {
				const desired = preferredYear || prev.geschaeftsjahr || new Date().getFullYear();
				const selected = options.find((item) => item.year === desired) || options[0];
				const year = selected?.year || '';
				const kategorie = !resetCategory && year === prev.geschaeftsjahr && selected?.kategorien.includes(prev.kategorie) ? prev.kategorie : '';
				return year === prev.geschaeftsjahr && kategorie === prev.kategorie ? prev : { geschaeftsjahr: year, kategorie };
			});
		} catch (error) {
			if (filterRequestRef.current !== request) return;
			console.error('EÜR-Filter konnten nicht geladen werden:', error);
			setFilterError('Geschäftsjahre und Typen konnten nicht geladen werden. Bitte aktualisieren.');
		} finally {
			if (filterRequestRef.current === request) setFiltersLoading(false);
		}
	}, []);

	useEffect(() => { loadFilterOptions(); }, [loadFilterOptions]);

	const loadInvoiceStats = useCallback(async ({ silent = false } = {}) => {
		const currentRequest = ++summaryRequestRef.current;
		if (!filters.geschaeftsjahr) {
			setLoading((prev) => ({ ...prev, summary: false }));
			return;
		}
		try {
			if (!silent) setLoading((prev) => ({ ...prev, summary: true }));
			const [statsResponse, reportResponse] = await Promise.all([
				api.get('/admin/invoices/stats', { params: { year: filters.geschaeftsjahr } }),
				api.get('/guv-rechnung/annual-report', { params: { year: filters.geschaeftsjahr } })
			]);
			if (!statsResponse.data?.success || !reportResponse.data?.success) throw new Error('Ungültige Jahresauswertung.');
			if (summaryRequestRef.current !== currentRequest) return;
			const annual = reportResponse.data.data;
			if (!Number.isFinite(annual?.totals?.income) || !Number.isFinite(annual?.totals?.expenses) ||
				!Array.isArray(annual.warnings) || (annual.totals.result !== null && !Number.isFinite(annual.totals.result)) ||
				(annual.totals.result === null && annual.warnings.length === 0)) throw new Error('Ungültige Jahresauswertung.');
			setErrors((prev) => ({ ...prev, summary: '' }));
			setInvoiceStats({
				paidIncome: annual.totals.income,
				openReceivables: toNumber(statsResponse.data.data.pendingAmount),
				openReceivablesCount: null,
				paidReceiptsCount: null,
				totalIncomeCount: null,
				totalExpenses: annual.totals.expenses,
				breakEvenPoint: annual.totals.result === null
					? (Math.round(annual.totals.income * 100) - Math.round(annual.totals.expenses * 100)) / 100
					: annual.totals.result,
				pendingChecks: annual.warnings.length
			});
		} catch (error) {
			if (summaryRequestRef.current !== currentRequest) return;
			setErrors((prev) => ({ ...prev, summary: 'Jahresauswertung nicht verfügbar; die Werte konnten nicht aktualisiert werden.' }));
			setInvoiceStats({ paidIncome: null, openReceivables: null, openReceivablesCount: null, paidReceiptsCount: null, totalIncomeCount: null, totalExpenses: null, breakEvenPoint: null, pendingChecks: null });
			console.error('Fehler beim Laden der Jahresauswertung:', error);
		} finally {
			if (summaryRequestRef.current === currentRequest) setLoading((prev) => ({ ...prev, summary: false }));
		}
	}, [filters.geschaeftsjahr]);

	const loadGuvRechnungen = useCallback(async ({ silent = false } = {}) => {
		const currentRequest = ++requestRef.current;
		requestRef.current = currentRequest;
		if (!filters.geschaeftsjahr) {
			setGuvRechnungen([]);
			setPagination((prev) => ({ ...prev, total: 0 }));
			setLoading((prev) => ({ ...prev, list: false }));
			return;
		}

		try {
			if (!silent) setLoading((prev) => ({ ...prev, list: true }));
			setErrors((prev) => ({ ...prev, list: '' }));

			const params = {
				skip: pagination.page * pagination.rowsPerPage,
				limit: pagination.rowsPerPage,
				geschaeftsjahr: filters.geschaeftsjahr
			};

			if (filters.kategorie) {
				params.kategorie = filters.kategorie;
			}

			const response = await api.get('/guv-rechnung', { params });

			if (requestRef.current !== currentRequest) {
				return;
			}

			setGuvRechnungen(response?.data?.data || []);
			setPagination((prev) => ({
				...prev,
				total: response?.data?.pagination?.total || 0
			}));
		} catch (error) {
			console.error('Fehler beim Laden der GuV-Rechnungen:', error);
			setErrors((prev) => ({
				...prev,
				list: error?.response?.data?.message || 'EÜR-Einträge konnten nicht geladen werden.'
			}));
		} finally {
			if (requestRef.current === currentRequest) {
				setLoading((prev) => ({ ...prev, list: false }));
			}
		}
	}, [filters.geschaeftsjahr, filters.kategorie, pagination.page, pagination.rowsPerPage]);

	useEffect(() => {
		loadGuvRechnungen();
	}, [loadGuvRechnungen]);

	useEffect(() => {
		loadInvoiceStats();
	}, [loadInvoiceStats]);

	const loadYearStatus = useCallback(async () => {
		const year = filters.geschaeftsjahr;
		if (!year) {
			setYearStatus({ year: null, closed: false, closedAt: null });
			return;
		}
		try {
			const response = await api.get('/guv-rechnung/year-status', { params: { year } });
			const status = response.data?.data;
			if (!response.data?.success || typeof status?.closed !== 'boolean') throw new Error('Ungültiger Jahresstatus.');
			setYearStatus({ year, closed: status.closed, closedAt: status.closedAt || null });
		} catch (error) {
			console.error('Status des Geschäftsjahres konnte nicht geladen werden:', error);
			setYearStatus({ year, closed: false, closedAt: null });
		}
	}, [filters.geschaeftsjahr]);

	useEffect(() => {
		loadYearStatus();
	}, [loadYearStatus]);

	const handleConfirmYearStatus = useCallback(async () => {
		const closed = yearConfirmTarget;
		if (typeof closed !== 'boolean') return;
		const year = filters.geschaeftsjahr;
		setYearSaving(true);
		try {
			const response = await api.put('/guv-rechnung/year-status', { year, closed, confirm: true });
			if (!response.data?.success) throw new Error('Status konnte nicht geändert werden.');
			toast.success(closed ? `Geschäftsjahr ${year} wurde abgeschlossen.` : `Geschäftsjahr ${year} wurde wieder geöffnet.`);
			setYearConfirmTarget(null);
			await loadYearStatus();
			await loadGuvRechnungen({ silent: true });
		} catch (error) {
			console.error('Status des Geschäftsjahres konnte nicht geändert werden:', error);
			toast.error(error?.response?.data?.message || 'Status des Geschäftsjahres konnte nicht geändert werden.');
		} finally {
			setYearSaving(false);
		}
	}, [yearConfirmTarget, filters.geschaeftsjahr, loadYearStatus, loadGuvRechnungen]);

	// Aktualisiert nach dem Speichern nur die betroffenen Daten im Hintergrund. Neue Einträge setzen Filter und Seite
	// zurück, damit sie sichtbar sind; bei Änderungen bleiben Filter, Seite und Scrollposition erhalten.
	const refreshAfterSave = useCallback(async (year, isNew) => {
		await loadFilterOptions(year, isNew, { silent: true });
		const sameYear = year === filters.geschaeftsjahr;
		if (isNew) setPagination((prev) => ({ ...prev, page: 0 }));
		if (sameYear && (!isNew || (!filters.kategorie && pagination.page === 0))) await loadGuvRechnungen({ silent: true });
		if (sameYear) await loadInvoiceStats({ silent: true });
	}, [filters.geschaeftsjahr, filters.kategorie, pagination.page, loadFilterOptions, loadGuvRechnungen, loadInvoiceStats]);

	const resetDialogState = useCallback(() => {
		if (localPreview.imageUrl) {
			URL.revokeObjectURL(localPreview.imageUrl);
		}
		if (localPreview.pdfUrl) {
			URL.revokeObjectURL(localPreview.pdfUrl);
		}

		setFormData(FORM_INITIAL_STATE);
		setSelectedFile(null);
		setLocalPreview({ imageUrl: '', pdfUrl: '' });
		setEditingEntry(null);
		setErrors((prev) => ({ ...prev, form: '', analyze: '' }));
	}, [localPreview.imageUrl, localPreview.pdfUrl]);

	const handleOpenDialog = useCallback(
		(entry = null) => {
			if (entry) {
				setEditingEntry(entry);
				setFormData({
					datum: entry.datum ? new Date(entry.datum).toISOString().slice(0, 10) : FORM_INITIAL_STATE.datum,
					typ: entry.typ || 'einkauf',
					beschreibung: entry.beschreibung || '',
					betrag: String(entry.betrag ?? ''),
					steuerKategorie: entry.steuerKategorie || 'rohstoffe',
					steuerAbzug: entry.steuerAbzug == null ? '' : String(entry.steuerAbzug),
					fahrtAbzugBestaetigt: entry.steuerKategorie === 'fahrtkosten' && entry.steuerAbzug != null,
					einnahmeZahlstatus: entry.einnahmeZahlstatus || 'ungeprueft',
					einnahmeEigenstaendig: Boolean(entry.einnahmeEigenstaendig),
					referenznummer: entry.referenznummer || '',
					steuerlaufnummer: entry.steuerlaufnummer || '',
					rechnungsteller: entry.rechnungsteller || '',
					bankdaten: entry.bankdaten || '',
					notizen: entry.notizen || '',
					quelle: entry.quelle || 'einzeln',
					image_url: entry.image_url || null,
					dokument_url: entry.dokument_url || null,
					positionen: Array.isArray(entry.positionen) ? entry.positionen : []
				});
			} else {
				resetDialogState();
			}
			setDialogOpen(true);
		},
		[resetDialogState]
	);

	const handleCloseDialog = useCallback(() => {
		setDialogOpen(false);
		resetDialogState();
	}, [resetDialogState]);

	const handleOpenFahrt = useCallback((entry = null) => {
		setEditingFahrt(entry);
		setFahrtError('');
		setFahrtForm(entry ? {
			datum: new Date(entry.datum).toISOString().slice(0, 10),
			start: entry.fahrt.start,
			ziel: entry.fahrt.ziel,
			anlass: entry.fahrt.anlass,
			kilometer: String(entry.fahrt.kilometer),
			bestaetigt: entry.steuerAbzug != null
		} : newFahrtForm());
		setFahrtOpen(true);
	}, []);

	const handleFahrtChange = useCallback((field, value) => {
		setFahrtForm((prev) => ({ ...prev, [field]: value, ...(field !== 'bestaetigt' ? { bestaetigt: false } : {}) }));
	}, []);

	const handleSaveFahrt = useCallback(async () => {
		const distance = String(fahrtForm.kilometer).replace(',', '.');
		if (!fahrtForm.datum || !fahrtForm.start.trim() || !fahrtForm.ziel.trim() || !fahrtForm.anlass.trim() ||
			!/^\d{1,6}([.]\d{1,2})?$/.test(distance) || Number(distance) <= 0 || fahrtbetrag(distance) <= 0) {
			setFahrtError('Bitte Datum, Start, Ziel, Anlass und eine gültige positive Kilometerzahl angeben.');
			return;
		}
		try {
			setLoading((prev) => ({ ...prev, save: true }));
			setFahrtError('');
			if (editingFahrt) {
				await api.put(`/guv-rechnung/fahrtkosten/${editingFahrt._id}`, fahrtForm);
			} else {
				await api.post('/guv-rechnung/fahrtkosten', fahrtForm);
			}
			setFahrtOpen(false);
			toast.success('Fahrtkosten wurden gespeichert.');
			const year = Number(fahrtForm.datum.slice(0, 4));
			await refreshAfterSave(year, !editingFahrt);
		} catch (error) {
			console.error('Fahrtkosten konnten nicht gespeichert werden:', error);
			setFahrtError(error?.response?.data?.message || 'Fahrtkosten konnten nicht gespeichert werden.');
		} finally {
			setLoading((prev) => ({ ...prev, save: false }));
		}
	}, [editingFahrt, fahrtForm, refreshAfterSave]);

	const handleOpenStrom = useCallback((entry = null) => {
		setEditingStrom(entry);
		setStromError('');
		setStromDatumManuell(Boolean(entry));
		setStromBild(null);
		setStromBildEntfernen(false);
		setStromForm(entry ? {
			datum: new Date(entry.datum).toISOString().slice(0, 10),
			geraet: entry.strom.geraet,
			von: new Date(entry.strom.von).toISOString().slice(0, 10),
			bis: new Date(entry.strom.bis).toISOString().slice(0, 10),
			methode: entry.strom.methode || 'messung',
			verbrauch: String(entry.strom.verbrauch),
			stunden: entry.strom.stunden == null ? '' : String(entry.strom.stunden),
			leistung: entry.strom.leistung == null ? '' : String(entry.strom.leistung),
			preis: String(entry.strom.preis),
			beleg: entry.strom.beleg || ''
		} : newStromForm());
		setStromOpen(true);
	}, []);

	const handleSaveStrom = useCallback(async () => {
		if (!stromForm.datum || !stromForm.geraet.trim() || !stromForm.von || !stromForm.bis || stromForm.von > stromForm.bis || stromBetrag === null || stromBetrag <= 0) {
			setStromError('Bitte Gerät, Zahlungsdatum, gültigen Zeitraum sowie positive Werte für Verbrauch und Preis angeben. Der Betrag muss mindestens 0,01 EUR betragen.');
			return;
		}
		try {
			setLoading((prev) => ({ ...prev, save: true }));
			setStromError('');
			const payload = new FormData();
			Object.entries(stromForm).forEach(([key, value]) => payload.append(key, value));
			if (stromBild) payload.append('bild', stromBild);
			if (stromBildEntfernen) payload.append('bildEntfernen', 'true');
			const config = { headers: { 'Content-Type': 'multipart/form-data' } };
			if (editingStrom) {
				await api.put(`/guv-rechnung/stromkosten/${editingStrom._id}`, payload, config);
			} else {
				await api.post('/guv-rechnung/stromkosten', payload, config);
			}
			setStromOpen(false);
			toast.success('Stromkosten wurden gespeichert.');
			const year = Number(stromForm.datum.slice(0, 4));
			await refreshAfterSave(year, !editingStrom);
		} catch (error) {
			console.error('Stromkosten konnten nicht gespeichert werden:', error);
			setStromError(error?.response?.data?.message || 'Stromkosten konnten nicht gespeichert werden.');
		} finally {
			setLoading((prev) => ({ ...prev, save: false }));
		}
	}, [editingStrom, stromForm, stromBetrag, stromBild, stromBildEntfernen, refreshAfterSave]);

	const handleImageUpload = useCallback(
		(event) => {
			const file = event.target.files?.[0];
			if (!file) {
				return;
			}

			const isImage = file.type.startsWith('image/');
			const isPdf = file.type === 'application/pdf';

			if (!isImage && !isPdf) {
				setErrors((prev) => ({
					...prev,
					analyze: 'Bitte nur Bild- oder PDF-Dateien hochladen.'
				}));
				return;
			}

			if (file.size > 10 * 1024 * 1024) {
				setErrors((prev) => ({
					...prev,
					analyze: 'Datei ist zu groß. Maximal 10 MB sind erlaubt.'
				}));
				return;
			}

			setErrors((prev) => ({ ...prev, analyze: '' }));
			setSelectedFile(file);

			if (localPreview.imageUrl) {
				URL.revokeObjectURL(localPreview.imageUrl);
			}
			if (localPreview.pdfUrl) {
				URL.revokeObjectURL(localPreview.pdfUrl);
			}

			const objectUrl = URL.createObjectURL(file);
			setLocalPreview({
				imageUrl: isImage ? objectUrl : '',
				pdfUrl: isPdf ? objectUrl : ''
			});
		},
		[localPreview.imageUrl, localPreview.pdfUrl]
	);

	const handleAnalyzeImage = useCallback(async () => {
		if (!selectedFile) {
			setErrors((prev) => ({ ...prev, analyze: 'Bitte zuerst eine Datei auswählen.' }));
			return;
		}

		try {
			setLoading((prev) => ({ ...prev, analyze: true }));
			setErrors((prev) => ({ ...prev, analyze: '' }));

			const payload = new FormData();
			payload.append('image', selectedFile);

			const response = await api.post('/guv-rechnung/analyze-image', payload, {
				headers: {
					'Content-Type': 'multipart/form-data'
				}
			});

			const analyzed = response?.data?.data || {};
			const detectedType = TRANSACTION_TYPES.find((item) => item.value === analyzed.typ)
				? analyzed.typ
				: 'einkauf';

			setFormData((prev) => ({
				...prev,
				typ: detectedType,
				beschreibung: analyzed.beschreibung || prev.beschreibung,
				betrag: analyzed.betrag ? String(analyzed.betrag) : prev.betrag,
				referenznummer: analyzed.referenznummer || prev.referenznummer,
				rechnungsteller: analyzed.rechnungsteller || prev.rechnungsteller,
				bankdaten: analyzed.bankdaten || prev.bankdaten,
				quelle: 'bildanalyse',
				image_url: analyzed.image_url || prev.image_url,
				dokument_url: analyzed.dokument_url || prev.dokument_url,
				positionen: Array.isArray(analyzed.positionen) ? analyzed.positionen : prev.positionen
			}));

			toast.success('Beleganalyse erfolgreich übernommen.');
		} catch (error) {
			console.error('Fehler bei der OCR-Analyse:', error);
			setErrors((prev) => ({
				...prev,
				analyze: error?.response?.data?.message || 'Analyse fehlgeschlagen.'
			}));
		} finally {
			setLoading((prev) => ({ ...prev, analyze: false }));
		}
	}, [selectedFile]);

	const handleFormChange = useCallback((field, value) => {
		setFormData((prev) => ({
			...prev,
			[field]: value,
			...(field === 'steuerKategorie' ? { steuerAbzug: '' } : {}),
			...(['datum', 'typ', 'beschreibung', 'betrag', 'steuerKategorie', 'steuerAbzug'].includes(field) ? { fahrtAbzugBestaetigt: false } : {})
		}));
	}, []);

	const handlePositionChange = useCallback((index, field, value) => {
		setFormData((prev) => {
			const next = [...(prev.positionen || [])];
			next[index] = { ...next[index], [field]: value };
			return { ...prev, positionen: next };
		});
	}, []);

	const handleAddPosition = useCallback(() => {
		setFormData((prev) => ({
			...prev,
			positionen: [...(prev.positionen || []), { beschreibung: '', betrag: '' }]
		}));
	}, []);

	const handleRemovePosition = useCallback((index) => {
		setFormData((prev) => ({
			...prev,
			positionen: (prev.positionen || []).filter((_, posIndex) => posIndex !== index)
		}));
	}, []);

	const handleSaveDialog = useCallback(async () => {
		const category = categories.find((item) => item.id === formData.steuerKategorie);
		const deductionText = String(formData.steuerAbzug).trim().replace(',', '.');
		const payload = {
			datum: formData.datum,
			typ: formData.typ,
			beschreibung: formData.beschreibung.trim(),
			betrag: toNumber(formData.betrag),
			steuerKategorie: formData.steuerKategorie,
			steuerAbzug: formData.typ !== 'einnahme' && (category?.manualDeduction || (category?.review && formData.fahrtAbzugBestaetigt)) && deductionText !== '' ? Number(deductionText) : null,
			einnahmeZahlstatus: formData.einnahmeZahlstatus,
			einnahmeEigenstaendig: formData.einnahmeEigenstaendig,
			referenznummer: formData.referenznummer.trim() || null,
			rechnungsteller: formData.rechnungsteller.trim() || null,
			bankdaten: formData.bankdaten.trim() || null,
			notizen: formData.notizen,
			quelle: formData.quelle,
			image_url: formData.image_url || null,
			dokument_url: formData.dokument_url || null,
			positionen: (formData.positionen || [])
				.map((item) => ({
					beschreibung: String(item?.beschreibung || '').trim(),
					betrag: toNumber(item?.betrag)
				}))
				.filter((item) => item.beschreibung && item.betrag >= 0)
		};

		if (!payload.datum || !payload.typ || !payload.beschreibung || payload.betrag <= 0) {
			setErrors((prev) => ({
				...prev,
				form: 'Bitte Datum, Typ, Beschreibung und einen positiven Betrag ausfüllen.'
			}));
			return;
		}
		if (formData.typ !== 'einnahme' && (!category ||
			((category.review || category.manualDeduction) && deductionText !== '' &&
				(!/^\d+(\.\d{1,2})?$/.test(deductionText) || Number(deductionText) > payload.betrag)) ||
			(category.review && formData.fahrtAbzugBestaetigt && deductionText === ''))) {
			setErrors((prev) => ({ ...prev, form: 'Bitte Kategorie und gegebenenfalls einen gültigen Abzug zwischen 0 und dem Belegbetrag angeben.' }));
			return;
		}

		try {
			setLoading((prev) => ({ ...prev, save: true }));
			setErrors((prev) => ({ ...prev, form: '' }));

			const isNew = !editingEntry?._id;
			if (editingEntry?._id) {
				await api.put(`/guv-rechnung/${editingEntry._id}`, payload);
				toast.success('EÜR-Eintrag wurde aktualisiert.');
			} else {
				await api.post('/guv-rechnung', payload);
				toast.success('EÜR-Eintrag wurde erstellt.');
			}

			handleCloseDialog();
			const year = Number(payload.datum.slice(0, 4));
			await refreshAfterSave(year, isNew);
		} catch (error) {
			console.error('Fehler beim Speichern:', error);
			setErrors((prev) => ({
				...prev,
				form: error?.response?.data?.message || 'Speichern fehlgeschlagen.'
			}));
		} finally {
			setLoading((prev) => ({ ...prev, save: false }));
		}
	}, [categories, editingEntry?._id, formData, handleCloseDialog, refreshAfterSave]);

	const handleDelete = useCallback(
		async (id) => {
			if (!id) {
				return;
			}

			const confirmed = window.confirm('Soll dieser EÜR-Eintrag wirklich gelöscht werden?');
			if (!confirmed) {
				return;
			}

			try {
				setLoading((prev) => ({ ...prev, delete: true }));
				await api.delete(`/guv-rechnung/${id}`);
				toast.success('Eintrag wurde gelöscht.');
				await loadFilterOptions(undefined, false, { silent: true });
				await loadInvoiceStats({ silent: true });

				const isLastItemOnPage = guvRechnungen.length === 1 && pagination.page > 0;
				if (isLastItemOnPage) {
					setPagination((prev) => ({ ...prev, page: prev.page - 1 }));
				} else {
					await loadGuvRechnungen({ silent: true });
				}
			} catch (error) {
				console.error('Fehler beim Löschen:', error);
				toast.error(error?.response?.data?.message || 'Löschen fehlgeschlagen.');
			} finally {
				setLoading((prev) => ({ ...prev, delete: false }));
			}
		},
		[guvRechnungen.length, loadFilterOptions, loadGuvRechnungen, loadInvoiceStats, pagination.page]
	);

	const handleRegenerateSequence = useCallback(async () => {
		const year = Number(filters.geschaeftsjahr);
		const confirmText = Number.isFinite(year)
			? `Belegnummern für ${year} prüfen und lückenlos neu vergeben?`
			: 'Belegnummern prüfen und lückenlos neu vergeben?';

		if (!window.confirm(confirmText)) {
			return;
		}

		try {
			setLoading((prev) => ({ ...prev, sequence: true }));
			const response = await api.post('/guv-rechnung/generate-sequence', {
				geschaeftsjahr: Number.isFinite(year) ? year : undefined
			});

			const updated = response?.data?.data?.totalUpdated;
			const successMessage = Number.isFinite(updated)
				? (updated === 0 ? 'Die Belegnummern sind bereits lückenlos.' : `Belegnummern aktualisiert (${updated} Einträge geändert).`)
				: response?.data?.message || 'Belegnummern wurden neu vergeben.';

			toast.success(successMessage);
			await loadGuvRechnungen({ silent: true });
			await loadInvoiceStats({ silent: true });
		} catch (error) {
			console.error('Fehler bei der Neuvergabe der Belegnummern:', error);
			toast.error(error?.response?.data?.message || 'Neuvergabe der Belegnummern fehlgeschlagen.');
		} finally {
			setLoading((prev) => ({ ...prev, sequence: false }));
		}
	}, [filters.geschaeftsjahr, loadGuvRechnungen, loadInvoiceStats]);

	const handleOpenReceiptViewer = useCallback((entry) => {
		if (!entry) {
			return;
		}

		if (entry.image_url) {
			setViewer({
				open: true,
				type: 'image',
				url: entry.image_url,
				title: `Beleg ${shortId(entry._id)}`
			});
			return;
		}

		if (entry.dokument_url) {
			setViewer({
				open: true,
				type: 'pdf',
				url: entry.dokument_url,
				title: `Dokument ${shortId(entry._id)}`
			});
			return;
		}

		toast('Für diesen Eintrag ist kein Beleg hinterlegt.');
	}, []);

	const handleOpenReport = useCallback(async () => {
		setReportOpen(true);
		setReport(null);
		setReportError('');
		setReportLoading(true);
		try {
			const response = await api.get('/guv-rechnung/annual-report', { params: { year: filters.geschaeftsjahr } });
			if (!response.data?.success) throw new Error('Ungültige Jahresauswertung.');
			setReport(response.data.data);
		} catch (error) {
			console.error('Jahresbericht konnte nicht geladen werden:', error);
			setReportError(error?.response?.data?.message || 'Jahresbericht konnte nicht geladen werden.');
		} finally {
			setReportLoading(false);
		}
	}, [filters.geschaeftsjahr]);

	const handleOpenReportEntry = useCallback(async (warning) => {
		if (!warning?.recordId || warning.recordType !== 'entry') return;
		setReportError('');
		setReportEntryLoading(warning.recordId);
		try {
			const response = await api.get(`/guv-rechnung/${warning.recordId}`);
			const entry = response.data?.data;
			if (!response.data?.success || !entry) throw new Error('EÜR-Eintrag konnte nicht geladen werden.');
			setReportOpen(false);
			if (entry.fahrt) handleOpenFahrt(entry);
			else if (entry.strom) handleOpenStrom(entry);
			else handleOpenDialog(entry);
		} catch (error) {
			console.error('EÜR-Eintrag konnte nicht aus dem Jahresbericht geöffnet werden:', error);
			setReportError(error?.response?.data?.message || error.message || 'EÜR-Eintrag konnte nicht geladen werden.');
		} finally {
			setReportEntryLoading('');
		}
	}, [handleOpenDialog, handleOpenFahrt, handleOpenStrom]);

	const handleDownloadReport = useCallback(async (format) => {
		if (!report) return;
		setReportDownload(format);
		try {
			const response = await api.get(`/guv-rechnung/annual-report/${format}`, {
				params: { year: report.year },
				responseType: 'blob'
			});
			const url = URL.createObjectURL(response.data);
			const link = document.createElement('a');
			link.href = url;
			link.download = `EUR-Vorbereitung-${report.year}.${format === 'excel' ? 'xlsx' : 'pdf'}`;
			link.click();
			URL.revokeObjectURL(url);
		} catch (error) {
			console.error('Jahresbericht konnte nicht heruntergeladen werden:', error);
			setReportError('Jahresbericht konnte nicht heruntergeladen werden.');
		} finally {
			setReportDownload('');
		}
	}, [report]);

	const summaryCards = useMemo(
		() => [
			{
				title: 'Einnahmen (bezahlt)',
				amount: invoiceStats.paidIncome,
				valueColor: 'success.main',
				subtitle:
					Number.isFinite(invoiceStats.paidReceiptsCount) && Number.isFinite(invoiceStats.totalIncomeCount)
						? `${invoiceStats.paidReceiptsCount} von ${invoiceStats.totalIncomeCount} Rechnungen`
						: 'Rechnungen, Marktbelege und bestätigte Einnahmen'
			},
			{
				title: 'Offene Forderungen',
				amount: invoiceStats.openReceivables,
				valueColor: 'warning.main',
				subtitle:
					Number.isFinite(invoiceStats.openReceivablesCount)
						? `${invoiceStats.openReceivablesCount} offene Rechnungen`
						: 'aus Rechnungsstatistik'
			},
			{
				title: 'Abziehbare Ausgaben',
				amount: invoiceStats.totalExpenses,
				valueColor: 'text.primary',
				subtitle: 'Ohne noch ungeprüfte Abzüge'
			},
			{
				title: 'Überschuss (vereinfacht)',
				amount: invoiceStats.breakEvenPoint,
				valueColor: null,
				subtitle: invoiceStats.pendingChecks > 0
					? `Vorläufig – ${invoiceStats.pendingChecks} ${invoiceStats.pendingChecks === 1 ? 'Prüfpunkt' : 'Prüfpunkte'} offen; ungeprüfte Posten können fehlen.`
					: 'Einnahmen minus Ausgaben',
				pending: invoiceStats.pendingChecks > 0
			}
		],
		[
			invoiceStats.breakEvenPoint,
			invoiceStats.openReceivables,
			invoiceStats.openReceivablesCount,
			invoiceStats.pendingChecks,
			invoiceStats.paidIncome,
			invoiceStats.paidReceiptsCount,
			invoiceStats.totalExpenses,
			invoiceStats.totalIncomeCount
		]
	);

	return (
		<Container maxWidth="xl" sx={{ py: { xs: 2, md: 3 } }}>
			<Stack spacing={2.5}>
				<Box sx={{ textAlign: { xs: 'center', sm: 'left' } }}>
					<Typography
						variant="h4"
						component="h1"
						fontWeight={700}
						sx={{ fontSize: { xs: '1.5rem', sm: '2.125rem' } }}
					>
						Einnahmen-Überschuss-Rechnung (EÜR)
					</Typography>
					<Typography
						variant="body2"
						color="text.secondary"
						sx={{ display: { xs: 'none', sm: 'block' } }}
					>
						Verwaltung, OCR-Analyse und Auswertung der Einnahmen und Ausgaben.
					</Typography>
				</Box>
				<Alert severity="info">
					Diese Übersicht ersetzt keine Steuererklärung. Bestehende Ausgaben ohne Kategorie sind als Rohstoffe vorbelegt;
					bitte Kategorien, Zahlungsdaten, Sonderfälle und Vollständigkeit prüfen.
				</Alert>

				<Grid
					container
					spacing={1.5}
					alignItems="stretch"
					sx={{ justifyContent: { xs: 'center', sm: 'flex-start' } }}
				>
					<Grid item xs={12} sm={6} lg={3}>
						<Button
							fullWidth
							size="large"
							variant="contained"
							color="primary"
							startIcon={<SearchIcon />}
							onClick={() => fileInputRef.current?.click()}
							disabled={yearClosed}
							sx={{ minHeight: 52, fontWeight: 700 }}
						>
							SCAN
						</Button>
					</Grid>
					<Grid item xs={6} sm={3} lg={2}>
						<Button
							fullWidth
							size="medium"
							variant="outlined"
							startIcon={<AddIcon />}
							onClick={() => handleOpenDialog()}
							disabled={yearClosed}
							sx={{ minHeight: 52 }}
						>
							Neu
						</Button>
					</Grid>
					<Grid item xs={6} sm={3} lg={2}>
						<Button fullWidth size="medium" variant="outlined" startIcon={<AddIcon />} onClick={() => handleOpenFahrt()} disabled={yearClosed} sx={{ minHeight: 52 }}>
							Fahrtkosten
						</Button>
					</Grid>
					<Grid item xs={6} sm={3} lg={2}>
						<Button fullWidth size="medium" variant="outlined" startIcon={<AddIcon />} onClick={() => handleOpenStrom()} disabled={yearClosed} sx={{ minHeight: 52 }}>
							Stromkosten
						</Button>
					</Grid>
					<Grid item xs={12} sm={6} lg={3}>
						<Button fullWidth size="medium" variant="contained" startIcon={<DownloadIcon />} onClick={handleOpenReport} disabled={!filters.geschaeftsjahr} sx={{ minHeight: 52 }}>
							EÜR-Jahresbericht
						</Button>
					</Grid>
					<Grid item xs={6} sm={3} lg={2}>
						<Button
							fullWidth
							size="medium"
							variant="outlined"
							startIcon={<RefreshIcon />}
							onClick={() => {
								loadFilterOptions();
								loadGuvRechnungen();
								loadInvoiceStats();
							}}
							sx={{ minHeight: 52 }}
						>
							Aktualisieren
						</Button>
					</Grid>
					<Grid item xs={12} sm={6} lg={3}>
						<Button
							fullWidth
							size="medium"
							variant="outlined"
							color="secondary"
							startIcon={<RefreshIcon />}
							onClick={handleRegenerateSequence}
							disabled={loading.sequence || !filters.geschaeftsjahr || yearClosed}
							sx={{ minHeight: 52 }}
						>
							{loading.sequence ? 'Prüfe...' : 'Belegnummern prüfen'}
						</Button>
					</Grid>
					<Grid item xs={12} sm={6} md={3} lg={2}>
						<TextField
							select
							fullWidth
							size="small"
							label="Geschäftsjahr"
							value={filters.geschaeftsjahr}
							disabled={filtersLoading || filterOptions.length === 0}
							onChange={(event) => {
								setPagination((prev) => ({ ...prev, page: 0 }));
								setFilters({ geschaeftsjahr: Number(event.target.value), kategorie: '' });
							}}
						>
							{filterOptions.map((option) => <MenuItem key={option.year} value={option.year}>{option.year}</MenuItem>)}
						</TextField>
					</Grid>
					<Grid item xs={12} sm={6} md={3} lg={3}>
						<TextField
							select
							fullWidth
							size="small"
							label="Typ-Filter"
							value={filters.kategorie}
							disabled={!filters.geschaeftsjahr || filtersLoading}
							onChange={(event) => {
								setPagination((prev) => ({ ...prev, page: 0 }));
								setFilters((prev) => ({ ...prev, kategorie: event.target.value }));
							}}
						>
							<MenuItem value="">Alle Typen</MenuItem>
							{(filterOptions.find((option) => option.year === filters.geschaeftsjahr)?.kategorien || [])
								.slice().sort((a, b) => {
									const label = (id) => id === 'einnahme' ? 'Einnahme' : categories.find((category) => category.id === id)?.label || 'Kategorie unbekannt';
									return label(a).localeCompare(label(b), 'de');
								}).map((id) => (
									<MenuItem key={id} value={id}>
										{id === 'einnahme' ? 'Einnahme' : categories.find((category) => category.id === id)?.label || 'Kategorie unbekannt'}
									</MenuItem>
								))}
						</TextField>
					</Grid>
					<Grid item xs={12} sm={12} md={6} lg={5}>
						<FormControlLabel
							sx={{ m: 0, minHeight: 40 }}
							control={(
								<Switch
									color="warning"
									checked={yearClosed}
									disabled={!filters.geschaeftsjahr || filtersLoading || yearSaving || yearStatus.year !== filters.geschaeftsjahr}
									onChange={(event) => setYearConfirmTarget(event.target.checked)}
									inputProps={{ 'aria-label': 'Geschäftsjahr abschließen' }}
								/>
							)}
							label={yearClosed ? `Geschäftsjahr ${filters.geschaeftsjahr} ist abgeschlossen` : 'Geschäftsjahr abschließen'}
						/>
					</Grid>
				</Grid>

				{yearClosed && (
					<Alert severity="warning">
						Das Geschäftsjahr {filters.geschaeftsjahr} ist abgeschlossen{yearStatus.closedAt ? ` (seit ${formatDate(yearStatus.closedAt)})` : ''}.
						Einträge und Rechnungen dieses Jahres sowie die Belegnummern können nicht mehr geändert werden.
						Zum Bearbeiten den Schalter „Geschäftsjahr abschließen“ wieder ausschalten.
					</Alert>
				)}

				<input
					ref={fileInputRef}
					type="file"
					accept="image/*,application/pdf"
					style={{ display: 'none' }}
					onChange={(event) => {
						handleImageUpload(event);
						if (!dialogOpen) {
							setDialogOpen(true);
						}
					}}
				/>

				{errors.list && <Alert severity="error">{errors.list}</Alert>}
				{errors.summary && <Alert severity="error">{errors.summary}</Alert>}
				{categoryError && <Alert severity="error">{categoryError}</Alert>}
				{filterError && <Alert severity="error">{filterError}</Alert>}
				{!filtersLoading && !filterError && filterOptions.length === 0 && <Alert severity="info">Noch keine Geschäftsjahre vorhanden. Erfassen Sie einen Eintrag, um ein Geschäftsjahr anzulegen.</Alert>}

				<Box
					sx={{
						display: 'grid',
						gridTemplateColumns: {
							xs: 'repeat(2, minmax(0, 1fr))',
							sm: 'repeat(2, minmax(0, 1fr))',
							lg: 'repeat(4, minmax(0, 1fr))'
						},
						gap: { xs: 1.25, sm: 1.5 },
						width: '100%',
						boxSizing: 'border-box',
						px: { xs: 1.5, sm: 0 },
						overflowX: 'clip'
					}}
				>
					{summaryCards.map((card) => (
						<Card key={card.title} variant="outlined" sx={{ height: '100%', width: '100%', minWidth: 0 }}>
							<CardContent
								sx={{
									textAlign: { xs: 'center', sm: 'left' },
									py: { xs: 1.5, sm: 2 },
									px: { xs: 1.25, sm: 2 }
								}}
							>
								<Typography variant="body2" color="text.secondary" gutterBottom sx={{ overflowWrap: 'anywhere' }}>
									{card.title}
								</Typography>
								<Typography
									component="div"
									sx={{
										fontWeight: 800,
										fontSize: { xs: '1.15rem', sm: '1.35rem' },
										lineHeight: 1.15,
										mt: 0.25,
										mb: { xs: 0, sm: 0.35 },
										color:
											card.valueColor ||
											(card.title === 'Überschuss (vereinfacht)'
												? (card.amount < 0 ? 'error.main' : 'success.main')
												: 'text.primary')
									}}
								>
									{loading.summary || filtersLoading ? 'Wird geladen …' : !filters.geschaeftsjahr ? '–' : card.amount === null ? (errors.summary ? 'Nicht verfügbar' : 'Prüfung offen') : formatCurrency(card.amount)}
								</Typography>
								<Typography variant="caption" color={card.pending ? 'warning.dark' : 'text.secondary'} sx={{ display: card.pending && filters.geschaeftsjahr && !filtersLoading && !loading.summary ? 'block' : { xs: 'none', sm: 'inline' } }}>
									{card.subtitle}
								</Typography>
								{card.pending && filters.geschaeftsjahr && !filtersLoading && !loading.summary && <Button size="small" onClick={handleOpenReport}>Prüfpunkte ansehen</Button>}
							</CardContent>
						</Card>
					))}
				</Box>

				<Paper variant="outlined" sx={{ overflow: 'hidden' }}>
					<TableContainer sx={{ maxHeight: 620, overflowX: 'hidden' }}>
						<Table stickyHeader size="small" sx={{ width: '100%', tableLayout: { xs: 'fixed', sm: 'auto' } }}>
							<TableHead>
								<TableRow>
									<TableCell
										sx={{
											position: { sm: 'sticky' },
											left: { sm: 0 },
											zIndex: { sm: 4 },
											backgroundColor: 'background.paper',
											minWidth: { xs: 0, sm: 170 },
											width: { xs: '48%', sm: 'auto' },
											px: { xs: 1, sm: 2 }
										}}
									>
										<Typography variant="body2" fontWeight={700} sx={{ display: { xs: 'block', sm: 'none' } }}>
											Beschreibung
										</Typography>
										<Typography variant="body2" fontWeight={700} sx={{ display: { xs: 'none', sm: 'block' } }}>
											Beleg
										</Typography>
									</TableCell>
									<TableCell sx={{ minWidth: 110, display: { xs: 'none', sm: 'table-cell' } }}>Datum</TableCell>
									<TableCell sx={{ minWidth: 130, display: { xs: 'none', sm: 'table-cell' } }}>
										Typ
									</TableCell>
									<TableCell sx={{ minWidth: 280, display: { xs: 'none', sm: 'table-cell' } }}>
										Beschreibung
									</TableCell>
									<TableCell align="right" sx={{ minWidth: { xs: 88, sm: 120 }, width: { xs: '24%', sm: 'auto' }, px: { xs: 1, sm: 2 } }}>
										Betrag
									</TableCell>
									<TableCell sx={{ minWidth: 140, display: { xs: 'none', sm: 'table-cell' } }}>
										Ref.
									</TableCell>
									<TableCell sx={{ minWidth: 140, display: { xs: 'none', sm: 'table-cell' } }}>
										Belegnr.
									</TableCell>
									<TableCell
										align="right"
										sx={{
											position: { sm: 'sticky' },
											right: { sm: 0 },
											zIndex: { sm: 4 },
											backgroundColor: 'background.paper',
											minWidth: { xs: 92, sm: 150 },
											width: { xs: '28%', sm: 'auto' },
											px: { xs: 1, sm: 2 }
										}}
									>
										Aktionen
									</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{loading.list ? (
									<TableRow>
										<TableCell colSpan={8}>
											<Stack direction="row" spacing={1.5} alignItems="center" py={2} justifyContent="center">
												<CircularProgress size={22} />
												<Typography variant="body2">Einträge werden geladen...</Typography>
											</Stack>
										</TableCell>
									</TableRow>
								) : null}

								{!loading.list && guvRechnungen.length === 0 ? (
									<TableRow>
										<TableCell colSpan={8}>
											<Typography variant="body2" color="text.secondary" py={2} textAlign="center">
												Keine EÜR-Einträge gefunden.
											</Typography>
										</TableCell>
									</TableRow>
								) : null}

								{!loading.list
									? guvRechnungen.map((entry) => (
											<TableRow key={entry._id} hover>
												<TableCell
													sx={{
														position: { sm: 'sticky' },
														left: { sm: 0 },
														zIndex: { sm: 2 },
														backgroundColor: 'background.paper',
														px: { xs: 1, sm: 2 }
													}}
												>
													<Stack spacing={0.4}>
														<Typography variant="body2" fontWeight={700} noWrap title={listDescription(entry)} sx={{ fontSize: { xs: '0.78rem', sm: '0.875rem' }, ...(entry.fahrt || entry.strom ? { display: 'flex', maxWidth: { xs: '100%', sm: 280 } } : {}) }}>
															{listDescriptionContent(entry)}
														</Typography>
														<Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'block', sm: 'none' } }}>
															{formatDate(entry.datum)}
														</Typography>
														<Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'none', sm: 'block' } }} noWrap>
															{shortId(entry._id)}
														</Typography>
														{entry.fahrt && <Typography variant="caption" color="text.secondary">Fahrtkosten · {entry.steuerAbzug == null ? 'Prüfung offen' : 'Abzug bestätigt'}</Typography>}
													</Stack>
												</TableCell>
												<TableCell sx={{ display: { xs: 'none', sm: 'table-cell' } }}>
													{formatDate(entry.datum)}
												</TableCell>
												<TableCell sx={{ display: { xs: 'none', sm: 'table-cell' } }}>
													<Chip
														size="small"
														label={entry.typ === 'einnahme' ? 'Einnahme' : (categories.find((category) => category.id === (entry.steuerKategorie || 'rohstoffe'))?.label || 'Kategorie unbekannt')}
														sx={categoryColor(entry.typ === 'einnahme' ? 'einnahme' : (entry.steuerKategorie || 'rohstoffe'), categories)}
													/>
												</TableCell>
												<TableCell sx={{ display: { xs: 'none', sm: 'table-cell' } }}>
													<Typography variant="body2" sx={{ maxWidth: 360, ...(entry.fahrt || entry.strom ? { display: 'flex' } : {}) }} noWrap title={entry.fahrt || entry.strom ? listDescription(entry) : undefined}>
														{entry.fahrt || entry.strom ? listDescriptionContent(entry) : entry.beschreibung}
													</Typography>
												</TableCell>
												<TableCell align="right" sx={{ fontWeight: 700, px: { xs: 1, sm: 2 } }}>
													{formatCurrency(entry.betrag)}
												</TableCell>
												<TableCell sx={{ display: { xs: 'none', sm: 'table-cell' } }}>
													<Typography variant="caption" color="text.secondary">
														{entry.referenznummer || '-'}
													</Typography>
												</TableCell>
												<TableCell sx={{ display: { xs: 'none', sm: 'table-cell' } }}>
													<Typography variant="caption" color="text.secondary">
														{entry.steuerlaufnummer || '-'}
													</Typography>
												</TableCell>
												<TableCell
													align="right"
													sx={{
														position: { sm: 'sticky' },
														right: { sm: 0 },
														zIndex: { sm: 2 },
														backgroundColor: 'background.paper',
														px: { xs: 0.25, sm: 2 }
													}}
												>
													<Stack direction="row" spacing={{ xs: 0, sm: 0.4 }} justifyContent="flex-end">
														<Tooltip title="Beleg anzeigen">
															<span>
																<IconButton
																	size="small"
																	onClick={() => handleOpenReceiptViewer(entry)}
																	disabled={!entry.image_url && !entry.dokument_url}
																	sx={{ p: { xs: 0.35, sm: 0.5 } }}
																>
																	<RemoveRedEyeIcon fontSize="small" />
																</IconButton>
															</span>
														</Tooltip>
														<Tooltip title={yearClosed ? 'Bearbeiten (Geschäftsjahr abgeschlossen)' : 'Bearbeiten'}>
															<span>
																<IconButton size="small" disabled={yearClosed} onClick={() => entry.fahrt ? handleOpenFahrt(entry) : entry.strom ? handleOpenStrom(entry) : handleOpenDialog(entry)} sx={{ p: { xs: 0.35, sm: 0.5 } }}>
																	<EditIcon fontSize="small" />
																</IconButton>
															</span>
														</Tooltip>
														<Tooltip title={yearClosed ? 'Geschäftsjahr abgeschlossen' : 'Löschen'}>
															<span>
																<IconButton
																	size="small"
																	color="error"
																	onClick={() => handleDelete(entry._id)}
																	disabled={loading.delete || yearClosed}
																	sx={{ p: { xs: 0.35, sm: 0.5 } }}
																>
																	<DeleteIcon fontSize="small" />
																</IconButton>
															</span>
														</Tooltip>
													</Stack>
												</TableCell>
											</TableRow>
										))
									: null}
							</TableBody>
						</Table>
					</TableContainer>

					<Divider />

					<Box
						sx={{
							display: { xs: 'flex', sm: 'none' },
							justifyContent: 'flex-end',
							px: 1,
							pt: 1,
							pb: 0.5
						}}
					>
						<TextField
							select
							size="small"
							label="Pro Seite"
							value={pagination.rowsPerPage}
							onChange={(event) => {
								const nextSize = Number(event.target.value);
								setPagination((prev) => ({
									...prev,
									rowsPerPage: nextSize,
									page: 0
								}));
							}}
							sx={{ width: 132 }}
						>
							<MenuItem value={20}>20</MenuItem>
							<MenuItem value={50}>50</MenuItem>
							<MenuItem value={100}>100</MenuItem>
						</TextField>
					</Box>

					<TablePagination
						component="div"
						count={pagination.total}
						page={pagination.page}
						onPageChange={(_, newPage) => setPagination((prev) => ({ ...prev, page: newPage }))}
						rowsPerPage={pagination.rowsPerPage}
						onRowsPerPageChange={(event) => {
							const nextSize = Number(event.target.value);
							setPagination((prev) => ({
								...prev,
								rowsPerPage: nextSize,
								page: 0
							}));
						}}
						rowsPerPageOptions={[20, 50, 100]}
						labelRowsPerPage="Rechnungen pro Seite"
						sx={{
							overflowX: 'hidden',
							'.MuiTablePagination-toolbar': {
								px: { xs: 1, sm: 2 },
								minHeight: { xs: 44, sm: 52 },
								flexWrap: { xs: 'wrap', sm: 'nowrap' },
								justifyContent: { xs: 'space-between', sm: 'flex-end' },
								rowGap: { xs: 0.5, sm: 0 }
							},
							'.MuiTablePagination-selectLabel, .MuiTablePagination-select': {
								display: { xs: 'none', sm: 'block' }
							},
							'.MuiTablePagination-input': {
								display: { xs: 'none', sm: 'inline-flex' }
							},
							'.MuiTablePagination-displayedRows': {
								mx: { xs: 0.5, sm: 2 },
								fontSize: { xs: '0.75rem', sm: '0.875rem' },
								whiteSpace: 'nowrap'
							},
							'.MuiTablePagination-actions': {
								ml: { xs: 0, sm: 2 }
							}
						}}
					/>
				</Paper>
			</Stack>

			<Dialog open={reportOpen} onClose={() => setReportOpen(false)} maxWidth="md" fullWidth>
				<DialogTitle>EÜR-Jahresbericht {report?.year || filters.geschaeftsjahr}</DialogTitle>
				<DialogContent dividers>
					<Stack spacing={2}>
						<Alert severity="info">Vorbereitung für die Steuererklärung, keine ELSTER-Datei. Bitte Zahlungsdaten, Zuordnung, Sonderfälle und Vollständigkeit steuerlich prüfen.</Alert>
						{reportLoading && <CircularProgress size={28} />}
						{reportError && <Alert severity="error">{reportError}</Alert>}
						{report && (
							<>
								<Typography>Berücksichtigte Einnahmen: <strong>{formatCurrency(report.totals.income)}</strong></Typography>
								<Typography>Berücksichtigte abziehbare Ausgaben: <strong>{formatCurrency(report.totals.expenses)}</strong></Typography>
								<Typography>Gewinn / Verlust: <strong>{report.totals.result === null ? 'Nicht abschließend – Prüfpunkte offen' : formatCurrency(report.totals.result)}</strong></Typography>
								<Typography variant="h6">Ausgaben nach Kategorie</Typography>
								{report.categoryTotals.length === 0 && <Typography>Keine Ausgaben erfasst.</Typography>}
								{report.categoryTotals.map((category) => (
									<Typography key={category.id}>{category.label}: {formatCurrency(category.amount)}{category.line ? ` (ELSTER 2026: Zeile ${category.line}, prüfen)` : ''}{category.pending ? ` – ${category.pending} offen` : ''}</Typography>
								))}
								{report.expenses.some((row) => row.source === 'Fahrtkosten') && (
									<>
										<Typography variant="h6">Fahrtkosten im Einzelnen</Typography>
										{report.expenses.filter((row) => row.source === 'Fahrtkosten').map((row) => (
											<Typography key={row.id} variant="body2">{formatDate(row.date)}: {row.description} – {formatCurrency(row.amount)} ({row.status})</Typography>
										))}
									</>
								)}
								{report.expenses.some((row) => row.source === 'Stromkosten') && (
									<>
										<Typography variant="h6">Stromkosten im Einzelnen</Typography>
										{report.expenses.filter((row) => row.source === 'Stromkosten').map((row) => (
											<Typography key={row.id} variant="body2">{formatDate(row.date)}: {row.description} – {formatCurrency(row.amount)} ({row.status})</Typography>
										))}
									</>
								)}
								{report.warnings.length > 0 ? (
									<Alert severity="warning">
										<Typography fontWeight={700}>Prüfpunkte ({report.warnings.length})</Typography>
										<Stack spacing={1} mt={1}>
											{report.warnings.map((warning, index) => {
												const warningData = warning && typeof warning === 'object' ? warning : {};
												const message = typeof warning === 'string' ? warning : warningData.message || 'Bitte diesen Eintrag prüfen.';
												const record = [...(report.expenses || []), ...(report.income || [])]
													.find((row) => row.id === warningData.recordId);
												const canOpenEntry = warningData.recordType === 'entry' && warningData.recordId;
												return (
													<Box key={warningData.recordId || message || index}>
														<Typography fontWeight={600}>
															{record
																? `${record.source}${record.category ? ` · ${record.category}` : ''}: ${record.description || record.reference || 'Eintrag'}`
																: message}
														</Typography>
														{record && (
															<Typography variant="caption" display="block">
																{[record.date && formatDate(record.date), record.belegnummer && `Belegnummer ${record.belegnummer}`, record.reference && `Referenz ${record.reference}`, record.amount != null && formatCurrency(record.amount)]
																	.filter(Boolean).join(' · ')}
															</Typography>
														)}
														<Typography variant="body2">
															{warningData.reason || (record ? record.status : message)}
														</Typography>
														{canOpenEntry && (
															<Button
																size="small"
																onClick={() => handleOpenReportEntry(warningData)}
																disabled={reportEntryLoading === warningData.recordId}
															>
																{reportEntryLoading === warningData.recordId ? 'Eintrag wird geladen …' : yearClosed ? 'Beleg ansehen (Jahr abgeschlossen)' : 'Beleg ansehen und bearbeiten'}
															</Button>
														)}
													</Box>
												);
											})}
										</Stack>
									</Alert>
								) : <Alert severity="success">Keine automatischen Prüfpunkte. Eine steuerliche Prüfung bleibt erforderlich.</Alert>}
							</>
						)}
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setReportOpen(false)}>Schließen</Button>
					<Button onClick={() => handleDownloadReport('excel')} disabled={!report || Boolean(reportDownload)} startIcon={<DownloadIcon />}>Excel</Button>
					<Button onClick={() => handleDownloadReport('pdf')} disabled={!report || Boolean(reportDownload)} startIcon={<PictureAsPdfIcon />}>PDF</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={stromOpen} onClose={() => !loading.save && setStromOpen(false)} maxWidth="sm" fullWidth>
				<DialogTitle>{editingStrom ? 'Stromkosten bearbeiten' : 'Stromkosten erfassen'}</DialogTitle>
				<DialogContent dividers>
					<Stack spacing={2}>
						<Alert severity="info">
							Nur den betrieblichen, möglichst gemessenen Verbrauch eintragen. Der Preis ist selbst einzugeben;
							Grundgebühren werden nicht automatisch berücksichtigt. Stromkosten nicht doppelt erfassen.
							Stromrechnung, Messwerte, Zahlungsdatum und steuerliche Zuordnung bitte prüfen.
						</Alert>
						{stromError && <Alert severity="error">{stromError}</Alert>}
						<TextField required fullWidth label="Gerät / Zweck" inputProps={{ maxLength: 120 }} value={stromForm.geraet} onChange={(event) => setStromForm((prev) => ({ ...prev, geraet: event.target.value }))} />
						<TextField required fullWidth type="date" label="Zeitraum von" InputLabelProps={{ shrink: true }} value={stromForm.von} onChange={(event) => setStromForm((prev) => ({ ...prev, von: event.target.value }))} />
						<TextField required fullWidth type="date" label="Zeitraum bis" InputLabelProps={{ shrink: true }} value={stromForm.bis} onChange={(event) => { const bis = event.target.value; setStromForm((prev) => ({ ...prev, bis, datum: stromDatumManuell ? prev.datum : bis })); }} />
						<TextField required fullWidth type="date" label="Zahlungs-/Belegdatum" InputLabelProps={{ shrink: true }} helperText="Das Zeitraumende wird vorgeschlagen. Bitte das tatsächliche Zahlungs-/Belegdatum prüfen: Es bestimmt das EÜR-Geschäftsjahr." value={stromForm.datum} onChange={(event) => { setStromDatumManuell(true); setStromForm((prev) => ({ ...prev, datum: event.target.value })); }} />
						<TextField select fullWidth label="Verbrauchsermittlung" value={stromForm.methode} onChange={(event) => setStromForm((prev) => ({ ...prev, methode: event.target.value, verbrauch: '' }))}>
							<MenuItem value="messung">Verbrauch direkt eingeben</MenuItem>
							<MenuItem value="berechnet">Aus Betriebsstunden schätzen</MenuItem>
						</TextField>
						{stromForm.methode === 'berechnet' ? (
							<>
								<TextField required fullWidth label="Betriebsstunden im Zeitraum (h)" inputProps={{ inputMode: 'decimal' }} helperText="Nur die Stunden des gewählten Zeitraums, nicht den gesamten Betriebsstundenzähler eintragen. Bis zu zwei Nachkommastellen." value={stromForm.stunden} onChange={(event) => setStromForm((prev) => ({ ...prev, stunden: event.target.value }))} />
								<TextField required fullWidth label="Durchschnittliche Leistung (W)" inputProps={{ inputMode: 'decimal' }} helperText="Durchschnittliche Leistungsaufnahme während des Betriebs; bis zu zwei Nachkommastellen." value={stromForm.leistung} onChange={(event) => setStromForm((prev) => ({ ...prev, leistung: event.target.value }))} />
								<Typography>Geschätzter Verbrauch: <strong>{stromVerbrauch === null ? '–' : `${formatKwh(stromVerbrauch)} kWh`}</strong></Typography>
							</>
						) : <TextField required fullWidth label="Betrieblicher Verbrauch (kWh)" inputProps={{ inputMode: 'decimal' }} helperText="Bis zu vier Nachkommastellen." value={stromForm.verbrauch} onChange={(event) => setStromForm((prev) => ({ ...prev, verbrauch: event.target.value }))} />}
						<TextField required fullWidth label="Strompreis (EUR/kWh)" inputProps={{ inputMode: 'decimal' }} helperText="Bis zu sechs Nachkommastellen; den zutreffenden Preis selbst eintragen." value={stromForm.preis} onChange={(event) => setStromForm((prev) => ({ ...prev, preis: event.target.value }))} />
						<TextField fullWidth label="Beleg- oder Messhinweis (optional)" inputProps={{ maxLength: 200 }} helperText="Messwerte und weitere Unterlagen bitte aufbewahren." value={stromForm.beleg} onChange={(event) => setStromForm((prev) => ({ ...prev, beleg: event.target.value }))} />
						<Stack direction="row" spacing={1} alignItems="center">
							<Button component="label" variant="outlined" startIcon={<UploadFileIcon />}>
								Belegbild auswählen
								<input hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
									const file = event.target.files?.[0];
									event.target.value = '';
									if (!file) return;
									if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
										setStromError('Bitte ein JPG-, PNG- oder WebP-Bild mit höchstens 5 MB auswählen.');
										return;
									}
									setStromError('');
									setStromBild(file);
									setStromBildEntfernen(false);
								}} />
							</Button>
							{(stromBild || (editingStrom?.image_url && !stromBildEntfernen)) && <Button onClick={() => { setStromBild(null); setStromBildEntfernen(Boolean(editingStrom?.image_url)); }}>Bild entfernen</Button>}
						</Stack>
						<Typography variant="body2">{stromBild ? `Neues Bild: ${stromBild.name}` : editingStrom?.image_url && !stromBildEntfernen ? 'Gespeichertes Belegbild bleibt erhalten.' : stromBildEntfernen ? 'Belegbild wird beim Speichern entfernt.' : 'Optional: JPG, PNG oder WebP bis 5 MB.'}</Typography>
						<Typography>Berechneter Betrag: <strong>{stromBetrag === null ? '–' : formatCurrency(stromBetrag)}</strong></Typography>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setStromOpen(false)} disabled={loading.save}>Abbrechen</Button>
					<Button variant="contained" startIcon={<SaveIcon />} onClick={handleSaveStrom} disabled={loading.save || yearClosed}>{loading.save ? 'Speichern...' : 'Speichern'}</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={fahrtOpen} onClose={() => !loading.save && setFahrtOpen(false)} maxWidth="sm" fullWidth>
				<DialogTitle>{editingFahrt ? 'Fahrtkosten bearbeiten' : 'Fahrtkosten erfassen'}</DialogTitle>
				<DialogContent dividers>
					<Stack spacing={2}>
						<Alert severity="info">
							Nur geschäftliche Auswärtsfahrten mit privatem Pkw. Erfasst werden die tatsächlich gefahrenen Kilometer
							(gegebenenfalls Hin- und Rückfahrt) mit vorgeschlagenen 0,30 EUR/km. Satz und Abziehbarkeit für das
							Steuerjahr bitte prüfen. Fahrten zur Betriebsstätte und andere Fahrzeuge
							können anders behandelt werden. Keine Kosten für dieselbe Fahrt doppelt erfassen.
						</Alert>
						{fahrtError && <Alert severity="error">{fahrtError}</Alert>}
						<TextField required fullWidth type="date" label="Fahrtdatum" InputLabelProps={{ shrink: true }} value={fahrtForm.datum} onChange={(event) => handleFahrtChange('datum', event.target.value)} />
						<TextField required fullWidth label="Start" inputProps={{ maxLength: 120 }} value={fahrtForm.start} onChange={(event) => handleFahrtChange('start', event.target.value)} />
						<TextField required fullWidth label="Ziel" inputProps={{ maxLength: 120 }} value={fahrtForm.ziel} onChange={(event) => handleFahrtChange('ziel', event.target.value)} />
						<TextField required fullWidth label="Geschäftlicher Anlass" inputProps={{ maxLength: 120 }} value={fahrtForm.anlass} onChange={(event) => handleFahrtChange('anlass', event.target.value)} />
						<TextField required fullWidth label="Tatsächlich gefahrene Kilometer" inputProps={{ inputMode: 'decimal' }} helperText="Gesamtstrecke, einschließlich Rückfahrt falls gefahren." value={fahrtForm.kilometer} onChange={(event) => handleFahrtChange('kilometer', event.target.value)} />
						<Typography>Berechneter Betrag: <strong>{fahrtbetrag(fahrtForm.kilometer) === null ? '–' : formatCurrency(fahrtbetrag(fahrtForm.kilometer))}</strong></Typography>
						<FormControlLabel control={<Checkbox checked={fahrtForm.bestaetigt} onChange={(event) => handleFahrtChange('bestaetigt', event.target.checked)} />} label="Ich habe die steuerliche Abziehbarkeit geprüft und bestätige den berechneten Betrag für den Jahresbericht." />
						<Typography variant="caption">Ohne Bestätigung wird die Fahrt gespeichert, aber im Jahresbericht als Prüfpunkt nicht eingerechnet. Änderungen setzen die Bestätigung zurück.</Typography>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setFahrtOpen(false)} disabled={loading.save}>Abbrechen</Button>
					<Button variant="contained" startIcon={<SaveIcon />} onClick={handleSaveFahrt} disabled={loading.save || yearClosed}>{loading.save ? 'Speichern...' : 'Speichern'}</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={dialogOpen} onClose={handleCloseDialog} maxWidth="lg" fullWidth>
				<DialogTitle>{editingEntry ? 'EÜR-Eintrag bearbeiten' : 'EÜR-Eintrag hinzufügen'}</DialogTitle>
				<DialogContent dividers>
					<Stack spacing={2}>
						{errors.form && <Alert severity="error">{errors.form}</Alert>}
						{errors.analyze && <Alert severity="warning">{errors.analyze}</Alert>}

						<Grid container spacing={1.5}>
							<Grid item xs={12} md={3}>
								<TextField
									fullWidth
									type="date"
									label="Zahlungs-/Belegdatum"
									InputLabelProps={{ shrink: true }}
									value={formData.datum}
									onChange={(event) => handleFormChange('datum', event.target.value)}
								/>
							</Grid>
							<Grid item xs={12} md={3}>
								<TextField
									select
									fullWidth
									label="Typ"
									value={formData.typ}
									onChange={(event) => handleFormChange('typ', event.target.value)}
								>
									{TRANSACTION_TYPES.map((type) => (
										<MenuItem key={type.value} value={type.value}>
											{type.label}
										</MenuItem>
									))}
								</TextField>
							</Grid>
							{formData.typ !== 'einnahme' ? (
								<>
									<Grid item xs={12} md={6}>
										<TextField select fullWidth label="Steuerkategorie" value={formData.steuerKategorie} onChange={(event) => handleFormChange('steuerKategorie', event.target.value)}>
											{categories.map((category) => <MenuItem key={category.id} value={category.id}>{category.label}</MenuItem>)}
										</TextField>
									</Grid>
									{(categories.find((category) => category.id === formData.steuerKategorie)?.review ||
										categories.find((category) => category.id === formData.steuerKategorie)?.manualDeduction) && (
										<>
											<Grid item xs={12} md={6}>
												<TextField fullWidth label="Abziehbarer Betrag (EUR)" value={formData.steuerAbzug}
													helperText={formData.steuerKategorie === 'fahrtkosten'
														? 'Den Betrag eingeben und die Abziehbarkeit bestätigen; sonst bleibt die Fahrt offen.'
														: 'Optional: leer bedeutet voller Betrag. Abschreibungen und Teilabzüge steuerlich prüfen und je Jahr eintragen.'}
													onChange={(event) => handleFormChange('steuerAbzug', event.target.value)} />
											</Grid>
											{formData.steuerKategorie === 'fahrtkosten' && (
												<Grid item xs={12}>
													<FormControlLabel control={<Checkbox checked={formData.fahrtAbzugBestaetigt} onChange={(event) => handleFormChange('fahrtAbzugBestaetigt', event.target.checked)} />} label="Ich habe die steuerliche Abziehbarkeit der Fahrtkosten geprüft und bestätige den abziehbaren Betrag." />
												</Grid>
											)}
										</>
									)}
								</>
							) : (
								<>
									<Grid item xs={12} md={6}>
										<TextField select fullWidth label="Bezahlstatus der Einnahme" value={formData.einnahmeZahlstatus} onChange={(event) => handleFormChange('einnahmeZahlstatus', event.target.value)}>
											<MenuItem value="ungeprueft">Noch prüfen</MenuItem>
											<MenuItem value="bezahlt">Bezahlt</MenuItem>
											<MenuItem value="offen">Offen</MenuItem>
										</TextField>
									</Grid>
									<Grid item xs={12}>
										<FormControlLabel control={<Checkbox checked={formData.einnahmeEigenstaendig} onChange={(event) => handleFormChange('einnahmeEigenstaendig', event.target.checked)} />} label="Als eigenständige Einnahme bestätigt (keine bereits erfasste Rechnung)" />
									</Grid>
								</>
							)}
							<Grid item xs={12} md={3}>
								<TextField
									fullWidth
									label="Betrag (EUR)"
									value={formData.betrag}
									onChange={(event) => handleFormChange('betrag', event.target.value)}
								/>
							</Grid>
							<Grid item xs={12} md={3}>
								<TextField
									fullWidth
									label="Referenznummer"
									value={formData.referenznummer}
									onChange={(event) => handleFormChange('referenznummer', event.target.value)}
								/>
							</Grid>
							<Grid item xs={12} md={6}>
								<TextField
									fullWidth
									label="Beschreibung"
									value={formData.beschreibung}
									onChange={(event) => handleFormChange('beschreibung', event.target.value)}
								/>
							</Grid>
							<Grid item xs={12} md={3}>
								<TextField
									fullWidth
									label="Rechnungssteller"
									value={formData.rechnungsteller}
									onChange={(event) => handleFormChange('rechnungsteller', event.target.value)}
								/>
							</Grid>
							<Grid item xs={12} md={3}>
								<TextField
									fullWidth
									label="Belegnummer (automatisch)"
									value={formData.steuerlaufnummer || (editingEntry ? '' : 'wird beim Speichern vergeben')}
									InputProps={{ readOnly: true }}
									helperText="Fortlaufend nach Zahlungsdatum; wird bei Nachträgen automatisch angepasst."
								/>
							</Grid>
							<Grid item xs={12}>
								<TextField
									fullWidth
									label="Bankdaten"
									value={formData.bankdaten}
									onChange={(event) => handleFormChange('bankdaten', event.target.value)}
								/>
							</Grid>
							<Grid item xs={12}>
								<TextField
									fullWidth
									multiline
									minRows={2}
									label="Notizen"
									value={formData.notizen}
									onChange={(event) => handleFormChange('notizen', event.target.value)}
								/>
							</Grid>
						</Grid>

						<Divider />

						<Stack spacing={1}>
							<Typography variant="subtitle1" fontWeight={700}>
								Upload und OCR-Bildanalyse
							</Typography>
							<Stack
								direction={{ xs: 'column', sm: 'row' }}
								spacing={1}
								alignItems={{ xs: 'stretch', sm: 'center' }}
							>
								<Button
									variant="outlined"
									startIcon={<UploadFileIcon />}
									onClick={() => fileInputRef.current?.click()}
								>
									Datei auswählen
								</Button>
								<Button
									variant="contained"
									startIcon={<AutoAwesomeIcon />}
									onClick={handleAnalyzeImage}
									disabled={loading.analyze || !selectedFile}
								>
									{loading.analyze ? 'Analysiere...' : 'Beleg scannen'}
								</Button>
								{selectedFile ? (
									<Typography variant="caption" color="text.secondary">
										{selectedFile.name}
									</Typography>
								) : null}
							</Stack>

							<Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
								{(localPreview.imageUrl || formData.image_url) && (
									<Paper variant="outlined" sx={{ p: 1, minWidth: 180, maxWidth: 260 }}>
										<Stack spacing={0.5}>
											<Stack direction="row" spacing={0.6} alignItems="center">
												<ImageIcon fontSize="small" />
												<Typography variant="caption">Bildvorschau</Typography>
											</Stack>
											<Box
												component="img"
												src={localPreview.imageUrl || formData.image_url}
												alt="Belegvorschau"
												sx={{ width: '100%', borderRadius: 1, objectFit: 'cover' }}
											/>
										</Stack>
									</Paper>
								)}

								{(localPreview.pdfUrl || formData.dokument_url) && (
									<Paper variant="outlined" sx={{ p: 1, minWidth: 180, maxWidth: 260 }}>
										<Stack spacing={0.5}>
											<Stack direction="row" spacing={0.6} alignItems="center">
												<PictureAsPdfIcon fontSize="small" />
												<Typography variant="caption">PDF hinterlegt</Typography>
											</Stack>
											<Button
												variant="text"
												size="small"
												onClick={() =>
													setViewer({
														open: true,
														type: 'pdf',
														url: localPreview.pdfUrl || formData.dokument_url,
														title: 'PDF Vorschau'
													})
												}
											>
												PDF öffnen
											</Button>
										</Stack>
									</Paper>
								)}
							</Stack>
						</Stack>

						<Divider />

						<Stack spacing={1}>
							<Stack direction="row" justifyContent="space-between" alignItems="center">
								<Typography variant="subtitle1" fontWeight={700}>
									Positionen
								</Typography>
								<Button size="small" startIcon={<AddIcon />} onClick={handleAddPosition}>
									Position hinzufügen
								</Button>
							</Stack>

							{(formData.positionen || []).length === 0 ? (
								<Typography variant="caption" color="text.secondary">
									Keine Positionen vorhanden.
								</Typography>
							) : null}

							<Stack spacing={1}>
								{(formData.positionen || []).map((position, index) => (
									<Grid container spacing={1} key={`pos-${index}`} alignItems="center">
										<Grid item xs={12} md={7}>
											<TextField
												fullWidth
												size="small"
												label={`Beschreibung ${index + 1}`}
												value={position?.beschreibung || ''}
												onChange={(event) =>
													handlePositionChange(index, 'beschreibung', event.target.value)
												}
											/>
										</Grid>
										<Grid item xs={8} md={4}>
											<TextField
												fullWidth
												size="small"
												label="Betrag"
												value={position?.betrag || ''}
												onChange={(event) => handlePositionChange(index, 'betrag', event.target.value)}
											/>
										</Grid>
										<Grid item xs={4} md={1}>
											<IconButton
												color="error"
												size="small"
												onClick={() => handleRemovePosition(index)}
											>
												<DeleteIcon fontSize="small" />
											</IconButton>
										</Grid>
									</Grid>
								))}
							</Stack>
						</Stack>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={handleCloseDialog}>Abbrechen</Button>
					<Button
						variant="contained"
						startIcon={<SaveIcon />}
						disabled={loading.save || yearClosed}
						onClick={handleSaveDialog}
					>
						{loading.save ? 'Speichern...' : 'Speichern'}
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={yearConfirmTarget !== null} onClose={() => !yearSaving && setYearConfirmTarget(null)} maxWidth="sm" fullWidth>
				<DialogTitle>
					{yearConfirmTarget ? `Geschäftsjahr ${filters.geschaeftsjahr} abschließen?` : `Geschäftsjahr ${filters.geschaeftsjahr} wieder öffnen?`}
				</DialogTitle>
				<DialogContent dividers>
					<Typography>
						{yearConfirmTarget
							? 'Die Belegnummern werden vor dem Abschluss lückenlos festgeschrieben. Danach können EÜR-Einträge und bezahlte Rechnungen dieses Jahres nicht mehr erfasst, geändert oder gelöscht werden.'
							: 'Das Geschäftsjahr wird wieder zur Bearbeitung freigegeben. Änderungen können die Belegnummern und Auswertungen verändern. Ein bereits erstellter Abschluss ist dann gegebenenfalls neu zu prüfen.'}
					</Typography>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setYearConfirmTarget(null)} disabled={yearSaving}>Abbrechen</Button>
					<Button variant="contained" color={yearConfirmTarget ? 'warning' : 'primary'} onClick={handleConfirmYearStatus} disabled={yearSaving}>
						{yearSaving ? 'Speichern...' : yearConfirmTarget ? 'Ja, Jahr abschließen' : 'Ja, Jahr wieder öffnen'}
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog
				open={viewer.open}
				onClose={() => setViewer({ open: false, type: '', url: '', title: '' })}
				maxWidth="lg"
				fullWidth
			>
				<DialogTitle>{viewer.title || 'Belegansicht'}</DialogTitle>
				<DialogContent dividers sx={{ minHeight: 480 }}>
					{viewer.type === 'image' ? (
						<Box
							component="img"
							src={viewer.url}
							alt="Beleg"
							sx={{ width: '100%', maxHeight: '75vh', objectFit: 'contain' }}
						/>
					) : null}

					{viewer.type === 'pdf' ? (
						<Box
							component="iframe"
							src={viewer.url}
							title="PDF Beleg"
							sx={{ width: '100%', minHeight: '72vh', border: 'none' }}
						/>
					) : null}
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setViewer({ open: false, type: '', url: '', title: '' })}>
						Schließen
					</Button>
				</DialogActions>
			</Dialog>
		</Container>
	);
};

export default AdminGuV;
