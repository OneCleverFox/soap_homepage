import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Card,
  CardContent,
  Chip,
  Grid,
  Link,
  List,
  ListItemButton,
  ListItemText,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography
} from '@mui/material';
import {
  CheckCircle as CheckIcon,
  ChevronRight as ChevronRightIcon,
  ShoppingBasket as EinkaufIcon,
  Build as ProduktionIcon,
  EmojiEvents as BestsellerIcon,
  PlaylistAddCheck as AufgabenIcon
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { dashboardAPI } from '../services/api';

const PRIO = {
  hoch: { label: 'Jetzt', color: 'error' },
  mittel: { label: 'Bald', color: 'warning' },
  niedrig: { label: 'Bei Gelegenheit', color: 'default' }
};
const DRINGLICHKEIT = {
  ausverkauft: { label: 'ausverkauft', color: 'error' },
  knapp: { label: 'knapp', color: 'warning' },
  bald: { label: 'bald', color: 'info' },
  ok: { label: 'ok', color: 'success' }
};
const KATEGORIE_ICON = { werkstuck: '🏺', druck3d: '🖨️', deko: '🪵', bilder: '🖼️', plotter: '✏️', schmuck: '💍', seife: '🧴' };

const reichweiteText = (tage) => {
  if (tage === null || tage === undefined) return '–';
  if (tage >= 365) return '> 1 Jahr';
  if (tage >= 60) return `ca. ${Math.round(tage / 30)} Monate`;
  return `${tage} Tage`;
};
const mengeText = (menge, einheit) => `${new Intl.NumberFormat('de-DE').format(menge)} ${einheit || ''}`.trim();

const Kopf = ({ icon, titel, untertitel }) => (
  <Box sx={{ mb: 1.5 }}>
    <Typography component="h2" sx={{ display: 'flex', alignItems: 'center', gap: 1, fontSize: '1.2rem', fontWeight: 700 }}>{icon}{titel}</Typography>
    {untertitel && <Typography variant="body2" color="text.secondary">{untertitel}</Typography>}
  </Box>
);

// „Was steht an?“ – priorisierte Aufgaben, Nachproduktion, Bestseller und Einkaufsliste auf einen Blick
const AdminTagesplan = ({ refreshKey }) => {
  const navigate = useNavigate();
  const [daten, setDaten] = useState(null);
  const [fehler, setFehler] = useState(null);

  const laden = useCallback(async () => {
    try {
      setFehler(null);
      const response = await dashboardAPI.getAufgaben();
      setDaten(response.data?.data || null);
    } catch (error) {
      setFehler(error.response?.data?.message || 'Aufgabenliste konnte nicht geladen werden');
    }
  }, []);

  useEffect(() => { laden(); }, [laden, refreshKey]);

  if (fehler) return <Alert severity="warning" sx={{ mb: 3 }}>{fehler}</Alert>;
  if (!daten) return <Skeleton variant="rounded" height={220} sx={{ mb: 3 }} />;

  const { aufgaben = [], nachproduktion = [], bestseller = [], einkaufsliste = [] } = daten;
  const dringend = aufgaben.filter((a) => a.prioritaet === 'hoch').length;

  return (
    <Grid container spacing={2} sx={{ mb: 4 }}>
      <Grid item xs={12} lg={6}>
        <Card sx={{ height: '100%', borderTop: 4, borderTopColor: dringend ? 'error.main' : 'success.main' }}>
          <CardContent>
            <Kopf
              icon={<AufgabenIcon color="primary" />}
              titel="Was steht an?"
              untertitel={aufgaben.length ? `${aufgaben.length} Aufgabe(n), ${dringend ? `davon ${dringend} dringend` : 'nichts davon dringend'} – wichtigste zuerst` : undefined}
            />
            {aufgaben.length === 0 ? (
              <Alert icon={<CheckIcon />} severity="success">Alles erledigt – nichts Dringendes offen.</Alert>
            ) : (
              <List dense disablePadding>
                {aufgaben.map((aufgabe) => (
                  <ListItemButton key={aufgabe.id} onClick={() => navigate(aufgabe.link)} sx={{ borderRadius: 1, alignItems: 'flex-start', px: 1 }}>
                    <Chip size="small" label={PRIO[aufgabe.prioritaet]?.label} color={PRIO[aufgabe.prioritaet]?.color} sx={{ mr: 1.5, mt: 0.5, width: 116, flexShrink: 0 }} />
                    <ListItemText
                      primary={aufgabe.titel}
                      secondary={`${aufgabe.bereich} · ${aufgabe.details}`}
                      primaryTypographyProps={{ fontWeight: 600 }}
                    />
                    <ChevronRightIcon color="action" sx={{ mt: 0.5 }} />
                  </ListItemButton>
                ))}
              </List>
            )}
          </CardContent>
        </Card>
      </Grid>

      <Grid item xs={12} lg={6}>
        <Card sx={{ height: '100%' }}>
          <CardContent>
            <Kopf
              icon={<ProduktionIcon color="primary" />}
              titel="Nachproduzieren"
              untertitel="Vorschlag für ca. 2 Monate Vorrat – berechnet aus den Verkäufen der letzten 12 Monate"
            />
            {nachproduktion.length === 0 ? (
              <Alert severity="success">Alle verkauften Produkte haben genug Bestand.</Alert>
            ) : (
              <Box sx={{ overflowX: 'auto' }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Produkt</TableCell>
                      <TableCell align="right">Bestand</TableCell>
                      <TableCell align="right">Verkauft</TableCell>
                      <TableCell align="right">Herstellen</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {nachproduktion.map((p) => (
                      <TableRow key={p._id} hover sx={{ cursor: 'pointer' }} onClick={() => navigate('/admin/lager')}>
                        <TableCell>
                          {KATEGORIE_ICON[p.kategorie] || ''} {p.name}{' '}
                          <Chip size="small" variant="outlined" label={DRINGLICHKEIT[p.dringlichkeit]?.label} color={DRINGLICHKEIT[p.dringlichkeit]?.color} />
                        </TableCell>
                        <TableCell align="right">{p.bestand}</TableCell>
                        <TableCell align="right">{p.verkauft}</TableCell>
                        <TableCell align="right"><strong>+{p.vorschlag}</strong></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Box>
            )}
          </CardContent>
        </Card>
      </Grid>

      <Grid item xs={12} lg={6}>
        <Card sx={{ height: '100%' }}>
          <CardContent>
            <Kopf
              icon={<BestsellerIcon color="primary" />}
              titel="Bestseller (12 Monate)"
              untertitel="Was sich verkauft – und wie lange der Bestand beim bisherigen Tempo reicht"
            />
            {bestseller.length === 0 ? (
              <Typography color="text.secondary">Noch keine Verkäufe aktiver Produkte in den letzten 12 Monaten.</Typography>
            ) : (
              <Box sx={{ overflowX: 'auto' }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Produkt</TableCell>
                      <TableCell align="right">Verkauft</TableCell>
                      <TableCell align="right">Bestand</TableCell>
                      <TableCell align="right">Reicht für</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {bestseller.map((p) => (
                      <TableRow key={p._id}>
                        <TableCell>
                          {KATEGORIE_ICON[p.kategorie] || ''} {p.name}
                          {p.letzterVerkauf && (
                            <Typography variant="caption" color="text.secondary" display="block">
                              zuletzt verkauft am {new Date(p.letzterVerkauf).toLocaleDateString('de-DE')}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell align="right">{p.verkauft}</TableCell>
                        <TableCell align="right">{p.bestand}</TableCell>
                        <TableCell align="right">
                          <Chip size="small" variant="outlined" label={reichweiteText(p.reichweiteTage)} color={DRINGLICHKEIT[p.dringlichkeit]?.color} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Box>
            )}
          </CardContent>
        </Card>
      </Grid>

      <Grid item xs={12} lg={6}>
        <Card sx={{ height: '100%' }}>
          <CardContent>
            <Kopf
              icon={<EinkaufIcon color="primary" />}
              titel="Einkaufsliste"
              untertitel="Materialien und Verpackungen am oder unter Mindestbestand"
            />
            {einkaufsliste.length === 0 ? (
              <Alert severity="success">Alle Materialien sind ausreichend vorrätig.</Alert>
            ) : (
              <Box sx={{ overflowX: 'auto' }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Material</TableCell>
                      <TableCell align="right">Vorrat</TableCell>
                      <TableCell align="right">Bestellen</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {einkaufsliste.map((m) => (
                      <TableRow key={`${m.typ}-${m.bezeichnung}`}>
                        <TableCell>
                          {m.produktlink ? <Link href={m.produktlink} target="_blank" rel="noopener noreferrer">{m.bezeichnung}</Link> : m.bezeichnung}
                          <Typography variant="caption" color="text.secondary" display="block">
                            {m.typ}{m.lieferant ? ` · ${m.lieferant}` : ''}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">
                          {m.leer ? <Chip size="small" color="error" label="leer" /> : mengeText(m.bestand, m.einheit)}
                          <Typography variant="caption" color="text.secondary" display="block">min. {mengeText(m.mindestbestand, m.einheit)}</Typography>
                        </TableCell>
                        <TableCell align="right"><strong>{mengeText(m.vorschlag, m.einheit)}</strong></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Box>
            )}
          </CardContent>
        </Card>
      </Grid>
    </Grid>
  );
};

export default AdminTagesplan;
