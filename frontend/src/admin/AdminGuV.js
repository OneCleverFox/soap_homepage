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

const TRANSACTION_TYPES = [
	{ value: 'einnahme', label: 'Einnahme' },
	{ value: 'einkauf', label: 'Einkauf' },
	{ value: 'material', label: 'Material' },
	{ value: 'arbeit', label: 'Arbeit' },
	{ value: 'sonstiges', label: 'Sonstiges' }
];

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

const toNumber = (value) => {
	const parsed = Number.parseFloat(String(value).replace(',', '.'));
	return Number.isFinite(parsed) ? parsed : 0;
};

const AdminGuV = () => {
	const fileInputRef = useRef(null);
	const requestRef = useRef(0);
	const summaryRequestRef = useRef(0);

	const [guvRechnungen, setGuvRechnungen] = useState([]);
	const [invoiceStats, setInvoiceStats] = useState({
		paidIncome: 0,
		openReceivables: 0,
		openReceivablesCount: null,
		paidReceiptsCount: null,
		totalIncomeCount: null,
		totalExpenses: 0,
		breakEvenPoint: 0
	});
	const [formData, setFormData] = useState(FORM_INITIAL_STATE);
	const [pagination, setPagination] = useState({
		page: 0,
		rowsPerPage: 20,
		total: 0
	});
	const [filters, setFilters] = useState({
		geschaeftsjahr: new Date().getFullYear(),
		typ: ''
	});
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
	const [reportError, setReportError] = useState('');
	const [report, setReport] = useState(null);
	const [editingEntry, setEditingEntry] = useState(null);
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

	const loadInvoiceStats = useCallback(async () => {
		const currentRequest = ++summaryRequestRef.current;
		try {
			setLoading((prev) => ({ ...prev, summary: true }));
			const [statsResponse, reportResponse] = await Promise.all([
				api.get('/admin/invoices/stats', { params: { year: filters.geschaeftsjahr } }),
				api.get('/guv-rechnung/annual-report', { params: { year: filters.geschaeftsjahr } })
			]);
			if (!statsResponse.data?.success || !reportResponse.data?.success) throw new Error('Ungültige Jahresauswertung.');
			if (summaryRequestRef.current !== currentRequest) return;
			const annual = reportResponse.data.data;
			setErrors((prev) => ({ ...prev, summary: '' }));
			setInvoiceStats({
				paidIncome: annual.totals.income,
				openReceivables: toNumber(statsResponse.data.data.pendingAmount),
				openReceivablesCount: null,
				paidReceiptsCount: null,
				totalIncomeCount: null,
				totalExpenses: annual.totals.expenses,
				breakEvenPoint: annual.totals.result
			});
		} catch (error) {
			if (summaryRequestRef.current !== currentRequest) return;
			setErrors((prev) => ({ ...prev, summary: 'Jahresauswertung nicht verfügbar; die Werte konnten nicht aktualisiert werden.' }));
			setInvoiceStats({ paidIncome: null, openReceivables: null, openReceivablesCount: null, paidReceiptsCount: null, totalIncomeCount: null, totalExpenses: null, breakEvenPoint: null });
			console.error('Fehler beim Laden der Jahresauswertung:', error);
		} finally {
			if (summaryRequestRef.current === currentRequest) setLoading((prev) => ({ ...prev, summary: false }));
		}
	}, [filters.geschaeftsjahr]);

	const loadGuvRechnungen = useCallback(async () => {
		const currentRequest = Date.now();
		requestRef.current = currentRequest;

		try {
			setLoading((prev) => ({ ...prev, list: true }));
			setErrors((prev) => ({ ...prev, list: '' }));

			const params = {
				skip: pagination.page * pagination.rowsPerPage,
				limit: pagination.rowsPerPage,
				geschaeftsjahr: filters.geschaeftsjahr
			};

			if (filters.typ) {
				params.typ = filters.typ;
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
	}, [filters.geschaeftsjahr, filters.typ, pagination.page, pagination.rowsPerPage]);

	useEffect(() => {
		loadGuvRechnungen();
	}, [loadGuvRechnungen]);

	useEffect(() => {
		loadInvoiceStats();
	}, [loadInvoiceStats]);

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
		setFormData((prev) => ({ ...prev, [field]: value, ...(field === 'steuerKategorie' ? { steuerAbzug: '' } : {}) }));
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
			steuerAbzug: formData.typ !== 'einnahme' && category?.review && deductionText !== '' ? Number(deductionText) : null,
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
		if (formData.typ !== 'einnahme' && (!category || (deductionText !== '' && category.review &&
			(!/^\d+(\.\d{1,2})?$/.test(deductionText) || payload.steuerAbzug > payload.betrag)))) {
			setErrors((prev) => ({ ...prev, form: 'Bitte Kategorie und gegebenenfalls einen gültigen Abzug zwischen 0 und dem Belegbetrag angeben.' }));
			return;
		}

		try {
			setLoading((prev) => ({ ...prev, save: true }));
			setErrors((prev) => ({ ...prev, form: '' }));

			if (editingEntry?._id) {
				await api.put(`/guv-rechnung/${editingEntry._id}`, payload);
				toast.success('EÜR-Eintrag wurde aktualisiert.');
			} else {
				await api.post('/guv-rechnung', payload);
				toast.success('EÜR-Eintrag wurde erstellt.');
			}

			handleCloseDialog();
			await loadGuvRechnungen();
			await loadInvoiceStats();
		} catch (error) {
			console.error('Fehler beim Speichern:', error);
			setErrors((prev) => ({
				...prev,
				form: error?.response?.data?.message || 'Speichern fehlgeschlagen.'
			}));
		} finally {
			setLoading((prev) => ({ ...prev, save: false }));
		}
	}, [categories, editingEntry?._id, formData, handleCloseDialog, loadGuvRechnungen, loadInvoiceStats]);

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

				const isLastItemOnPage = guvRechnungen.length === 1 && pagination.page > 0;
				if (isLastItemOnPage) {
					setPagination((prev) => ({ ...prev, page: prev.page - 1 }));
				} else {
					await loadGuvRechnungen();
					await loadInvoiceStats();
				}
			} catch (error) {
				console.error('Fehler beim Löschen:', error);
				toast.error(error?.response?.data?.message || 'Löschen fehlgeschlagen.');
			} finally {
				setLoading((prev) => ({ ...prev, delete: false }));
			}
		},
		[guvRechnungen.length, loadGuvRechnungen, loadInvoiceStats, pagination.page]
	);

	const handleRegenerateSequence = useCallback(async () => {
		const year = Number(filters.geschaeftsjahr);
		const confirmText = Number.isFinite(year)
			? `Laufende Nummern für ${year} neu berechnen?`
			: 'Laufende Nummern neu berechnen?';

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
				? `Laufende Nummern neu berechnet (${updated} Einträge).`
				: response?.data?.message || 'Laufende Nummern wurden neu berechnet.';

			toast.success(successMessage);
			await loadGuvRechnungen();
			await loadInvoiceStats();
		} catch (error) {
			console.error('Fehler bei der Neuberechnung der laufenden Nummern:', error);
			toast.error(error?.response?.data?.message || 'Neuberechnung der laufenden Nummern fehlgeschlagen.');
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
				subtitle: 'Einnahmen minus Ausgaben'
			}
		],
		[
			invoiceStats.breakEvenPoint,
			invoiceStats.openReceivables,
			invoiceStats.openReceivablesCount,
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
							sx={{ minHeight: 52 }}
						>
							Neu
						</Button>
					</Grid>
					<Grid item xs={12} sm={6} lg={3}>
						<Button fullWidth size="medium" variant="contained" startIcon={<DownloadIcon />} onClick={handleOpenReport} sx={{ minHeight: 52 }}>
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
							disabled={loading.sequence}
							sx={{ minHeight: 52 }}
						>
							{loading.sequence ? 'Berechne...' : 'Lfd. Nr. neu berechnen'}
						</Button>
					</Grid>
					<Grid item xs={12} sm={6} md={3} lg={2}>
						<TextField
							fullWidth
							size="small"
							label="Geschäftsjahr"
							type="number"
							value={filters.geschaeftsjahr}
							onChange={(event) => {
								setPagination((prev) => ({ ...prev, page: 0 }));
								setFilters((prev) => ({ ...prev, geschaeftsjahr: Number(event.target.value || 0) }));
							}}
							inputProps={{ min: 2000, max: 2100 }}
						/>
					</Grid>
					<Grid item xs={12} sm={6} md={3} lg={3}>
						<TextField
							select
							fullWidth
							size="small"
							label="Typ-Filter"
							value={filters.typ}
							onChange={(event) => {
								setPagination((prev) => ({ ...prev, page: 0 }));
								setFilters((prev) => ({ ...prev, typ: event.target.value }));
							}}
						>
							<MenuItem value="">Alle Typen</MenuItem>
							{TRANSACTION_TYPES.map((type) => (
								<MenuItem key={type.value} value={type.value}>
									{type.label}
								</MenuItem>
							))}
						</TextField>
					</Grid>
				</Grid>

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
									{loading.summary ? 'Wird geladen …' : card.amount === null ? (errors.summary ? 'Nicht verfügbar' : 'Prüfung offen') : formatCurrency(card.amount)}
								</Typography>
								<Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'none', sm: 'inline' } }}>
									{card.subtitle}
								</Typography>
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
										Lfd. Nr.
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
														<Typography variant="body2" fontWeight={700} noWrap sx={{ fontSize: { xs: '0.78rem', sm: '0.875rem' } }}>
															{entry.beschreibung || 'Keine Beschreibung'}
														</Typography>
														<Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'block', sm: 'none' } }}>
															{formatDate(entry.datum)}
														</Typography>
														<Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'none', sm: 'block' } }} noWrap>
															{shortId(entry._id)}
														</Typography>
													</Stack>
												</TableCell>
												<TableCell sx={{ display: { xs: 'none', sm: 'table-cell' } }}>
													{formatDate(entry.datum)}
												</TableCell>
												<TableCell sx={{ display: { xs: 'none', sm: 'table-cell' } }}>
													<Chip
														size="small"
														label={entry.typ === 'einnahme' ? 'Einnahme' : (categories.find((category) => category.id === (entry.steuerKategorie || 'rohstoffe'))?.label || 'Kategorie unbekannt')}
														color={entry.typ === 'einnahme' ? 'success' : 'default'}
													/>
												</TableCell>
												<TableCell sx={{ display: { xs: 'none', sm: 'table-cell' } }}>
													<Typography variant="body2" sx={{ maxWidth: 360 }} noWrap>
														{entry.beschreibung}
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
														<Tooltip title="Bearbeiten">
															<IconButton size="small" onClick={() => handleOpenDialog(entry)} sx={{ p: { xs: 0.35, sm: 0.5 } }}>
																<EditIcon fontSize="small" />
															</IconButton>
														</Tooltip>
														<Tooltip title="Löschen">
															<span>
																<IconButton
																	size="small"
																	color="error"
																	onClick={() => handleDelete(entry._id)}
																	disabled={loading.delete}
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
								{report.warnings.length > 0 ? (
									<Alert severity="warning">
										<Typography fontWeight={700}>Prüfpunkte ({report.warnings.length})</Typography>
										{report.warnings.map((warning, index) => <Typography key={index} variant="body2">{warning}</Typography>)}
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
									{categories.find((category) => category.id === formData.steuerKategorie)?.review && (
										<Grid item xs={12} md={6}>
											<TextField fullWidth label="Geprüfter abziehbarer Betrag (EUR)" value={formData.steuerAbzug}
												helperText="Leer lassen, bis der Abzug geprüft ist. Abschreibungen bitte je Steuerjahr erfassen."
												onChange={(event) => handleFormChange('steuerAbzug', event.target.value)} />
										</Grid>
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
									label="Steuerlaufnummer"
									value={formData.steuerlaufnummer}
									onChange={(event) => handleFormChange('steuerlaufnummer', event.target.value)}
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
						disabled={loading.save}
						onClick={handleSaveDialog}
					>
						{loading.save ? 'Speichern...' : 'Speichern'}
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
