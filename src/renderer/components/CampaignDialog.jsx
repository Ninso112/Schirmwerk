import React, { useCallback, useEffect, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { confirmDialog } from './ConfirmDialog.jsx';
import { baueKompendium, kompendiumAlsMarkdown } from '../../shared/kompendium.js';
import { exportKompendium, openPrintableHtml, speichereTextdatei } from '../utils/export.js';
import '../styles/settings.css';
import '../styles/campaign.css';
import { fehlerText } from '../hooks/useToast.js';
import { VORLAGEN_NAMEN } from '../../shared/kampagnenVorlagen.js';
import { InhalteUebernehmen, KampagneAufraeumen, AbenteuerImport } from './KampagnenWerkzeuge.jsx';

export default function CampaignDialog({ open, onClose, onSwitch }) {
  const t = useT();
  const [campaigns, setCampaigns] = useState([]);
  const [activeName, setActiveName] = useState('');
  const [newName, setNewName] = useState('');
  const [vorlage, setVorlage] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [backups, setBackups] = useState([]);
  const [fuerSpieler, setFuerSpieler] = useState(false);

  const ipc = window?.electron?.ipc;

  const load = useCallback(async () => {
    if (!ipc?.invoke) return;
    setLoading(true);
    try {
      const [list, active] = await Promise.all([
        ipc.invoke('campaign:list'),
        // Ohne diese Abfrage bleibt activeName leer: die Markierung der
        // laufenden Kampagne fehlte und ihr "Laden"-Knopf blieb aktiv.
        ipc.invoke('campaign:getActive').catch(() => ''),
      ]);
      setCampaigns(Array.isArray(list) ? list : []);
      const aktiv = typeof active === 'string' && active ? active : '';
      if (aktiv) setActiveName(aktiv);
      const sicherungen = await ipc.invoke('backups:list', aktiv).catch(() => []);
      setBackups(Array.isArray(sicherungen) ? sicherungen : []);
    } catch (err) {
      setStatus(t('errorPrefix', { message: err.message }));
    } finally {
      setLoading(false);
    }
  }, [ipc, t]);

  useEffect(() => {
    if (!open) return;
    setStatus('');
    setNewName('');
    void load();
  }, [open, load]);

  // Kampagnenwechsel aus dem Hauptprozess übernehmen
  useEffect(() => {
    if (!ipc?.on) return;
    // Electron ruft Listener als (event, ...args) auf — der Name ist das
    // zweite Argument.
    const off = ipc.on('campaign:switched', (_event, name) => {
      const value = String(name || 'default');
      setActiveName(value);
      onSwitch?.(value);
    });
    return () => off?.();
  }, [ipc, onSwitch]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const handleCreate = useCallback(async () => {
    if (!newName.trim()) return;
    setLoading(true);
    setStatus('');
    try {
      await ipc.invoke('campaign:create', newName.trim(), vorlage || undefined);
      setNewName('');
      await load();
      setStatus(t('campaignCreated', { name: newName.trim() }));
    } catch (err) {
      setStatus(t('errorPrefix', { message: err.message }));
    } finally {
      setLoading(false);
    }
  }, [ipc, newName, vorlage, load, t]);

  const handleSwitch = useCallback(async (name) => {
    setLoading(true);
    setStatus('');
    try {
      await ipc.invoke('campaign:switch', name);
      setStatus(t('campaignLoaded', { name }));
    } catch (err) {
      setStatus(t('errorPrefix', { message: err.message }));
    } finally {
      setLoading(false);
    }
  }, [ipc, t]);

  // Kompendium der offenen Kampagne. Die getAll-Kanäle lesen immer die
  // aktive Datenbank, deshalb gibt es das nur für sie.
  const handleKompendium = useCallback(async (format) => {
    if (!ipc?.invoke || !activeName) return;
    setLoading(true);
    try {
      const kanaele = {
        scenes: 'story:getAll', plotHooks: 'plotHooks:getAll', characters: 'characters:getAll',
        npcs: 'npcs:getAll', locations: 'locations:getAll', factions: 'factions:getAll',
        quests: 'quests:getAll', items: 'items:getAll', sessions: 'sessions:getAll',
        notes: 'notes:getAll', randomTables: 'randomTables:getAll', chronicle: 'chronicle:getAll', clues: 'clues:getAll',
        hall: 'hall:getAll',
      };
      const werte = await Promise.all(Object.values(kanaele).map((k) => ipc.invoke(k)));
      const daten = Object.fromEntries(Object.keys(kanaele).map((k, i) => [k, werte[i] || []]));
      const titel = fuerSpieler ? t('kompTitlePlayers', { name: activeName }) : activeName;
      const stand = t('kompAsOf', { datum: new Date().toLocaleDateString() });
      const kapitel = baueKompendium(daten, { fuerSpieler, t });
      if (format === 'markdown') {
        speichereTextdatei(`${activeName}${fuerSpieler ? '-spieler' : ''}.md`, kompendiumAlsMarkdown(titel, stand, kapitel));
      } else {
        openPrintableHtml(exportKompendium(titel, stand, kapitel));
      }
    } catch (err) {
      setStatus(t('errorPrefix', { message: err.message }));
    } finally {
      setLoading(false);
    }
  }, [ipc, activeName, fuerSpieler, t]);

  const handleExport = useCallback(async (name) => {
    setStatus('');
    try {
      const res = await ipc.invoke('campaign:export', name);
      if (res?.ok) setStatus(t('campaignExported', { path: res.path }));
    } catch (err) {
      setStatus(t('campaignExportFailed', { message: err.message }));
    }
  }, [ipc, t]);

  const handleImport = useCallback(async () => {
    setStatus('');
    try {
      const res = await ipc.invoke('campaign:import');
      if (res?.ok) {
        await load();
        setStatus(t('campaignImported', { name: res.name }));
      }
    } catch (err) {
      setStatus(t('campaignImportFailed', { message: err.message }));
    }
  }, [ipc, load, t]);

  const handleDelete = useCallback(async (name) => {
    const ok = await confirmDialog({
      title: t('campaignDeleteTitle'),
      message: t('campaignDeleteConfirm', { name }),
      confirmLabel: t('delete'),
      danger: true,
    });
    if (!ok) return;
    setLoading(true);
    setStatus('');
    try {
      await ipc.invoke('campaign:delete', name);
      await load();
      setStatus(t('campaignDeleted', { name }));
    } catch (err) {
      setStatus(t('errorPrefix', { message: err.message }));
    } finally {
      setLoading(false);
    }
  }, [ipc, load, t]);

  const handleBackupNow = useCallback(async () => {
    setLoading(true);
    setStatus('');
    try {
      const res = await ipc.invoke('backups:create', activeName);
      if (res?.ok) setStatus(t('backupCreated', { path: res.path }));
      else setStatus(t('errorPrefix', { message: res?.error || '' }));
      await load();
    } catch (err) {
      setStatus(t('errorPrefix', { message: fehlerText(err) }));
    } finally {
      setLoading(false);
    }
  }, [ipc, activeName, load, t]);

  const handleRestore = useCallback(async (backup) => {
    // Der einzige Vorgang in der App, der Daten unwiederbringlich
    // überschreibt — deshalb mit Nachfrage und Sicherheitskopie.
    const ok = await confirmDialog({
      title: t('backupRestoreTitle'),
      message: t('backupRestoreConfirm', { name: backup.name, campaign: activeName }),
      confirmLabel: t('backupRestoreAction'),
      danger: true,
    });
    if (!ok) return;
    setLoading(true);
    setStatus('');
    try {
      const res = await ipc.invoke('backups:restore', { name: activeName, path: backup.path });
      if (res?.ok) setStatus(t('backupRestored', { name: backup.name }));
      else setStatus(t('errorPrefix', { message: res?.error || '' }));
      await load();
    } catch (err) {
      setStatus(t('errorPrefix', { message: fehlerText(err) }));
    } finally {
      setLoading(false);
    }
  }, [ipc, activeName, load, t]);

  if (!open) return null;

  return (
    <div
      className="settings-overlay"
      role="presentation"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      <div className="settings-dialog campaign-dialog" role="dialog" aria-modal="true" aria-label={t('campaignAria')}>
        <header className="settings-header">
          <div>
            <div className="settings-title">{t('campaignTitle')}</div>
            <div className="settings-subtitle">{t('campaignSubtitle')}</div>
          </div>
          <button type="button" className="settings-close" onClick={onClose} aria-label={t('close')}>✕</button>
        </header>

        <div className="settings-body">
          <section className="settings-panel">
            <div className="settings-form">

              {/* New Campaign */}
              <div className="settings-field">
                <label className="settings-label">{t('newCampaignLabel')}</label>
                <div className="settings-row">
                  <input
                    className="settings-input"
                    type="text"
                    value={newName}
                    onChange={e => setNewName(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') handleCreate(); }}
                    placeholder={t('placeholderLocationName')}
                    disabled={loading}
                  />
                  <select className="settings-input" value={vorlage} onChange={(e) => setVorlage(e.target.value)} aria-label={t('templateLabel')} disabled={loading}>
                    <option value="">{t('templateNone')}</option>
                    {VORLAGEN_NAMEN.map((v) => <option key={v} value={v}>{t(`template_${v}`)}</option>)}
                  </select>
                  <button
                    type="button"
                    className="settings-button settings-button--primary"
                    onClick={handleCreate}
                    disabled={loading || !newName.trim()}
                  >
                    {t('create')}
                  </button>
                </div>
                <div className="settings-help">{t('templateHint')}</div>
              </div>

              {/* Campaign List */}
              <div className="settings-field">
                <div className="settings-label">{t('existingCampaigns')}</div>
                {loading && <div className="settings-help">{t('loading')}</div>}
                {!loading && campaigns.length === 0 && (
                  <div className="settings-help">{t('noCampaigns')}</div>
                )}
                <div className="campaign-list">
                  {campaigns.map(name => (
                    <div key={name} className={`campaign-item ${name === activeName ? 'is-active' : ''}`}>
                      <span className="campaign-name">{name}</span>
                      <div className="campaign-actions">
                        <button
                          type="button"
                          className="settings-button"
                          onClick={() => handleSwitch(name)}
                          disabled={loading || name === activeName}
                          title={t('campaignLoad')}
                        >
                          {t('campaignLoadShort')}
                        </button>
                        <button
                          type="button"
                          className="settings-button"
                          onClick={() => handleExport(name)}
                          disabled={loading}
                          title={t('campaignExportTitle')}
                        >
                          {t('exportShort')}
                        </button>
                        {name !== 'default' && (
                          <button
                            type="button"
                            className="settings-button settings-button--danger"
                            onClick={() => handleDelete(name)}
                            disabled={loading}
                            title={t('campaignDeleteTitle')}
                          >
                            {t('delete')}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Kompendium */}
              <div className="settings-field">
                <label className="settings-label">{t('kompLabel', { name: activeName })}</label>
                <div className="settings-help">{t('kompHint')}</div>
                <label className="settings-help campaign-check">
                  <input type="checkbox" checked={fuerSpieler} onChange={(e) => setFuerSpieler(e.target.checked)} />
                  {t('kompForPlayers')}
                </label>
                <div className="settings-actions">
                  <button
                    type="button"
                    className="settings-button settings-button--secondary"
                    onClick={() => handleKompendium('druck')}
                    disabled={loading || !activeName}
                  >
                    {t('kompPrint')}
                  </button>
                  <button
                    type="button"
                    className="settings-button settings-button--secondary"
                    onClick={() => handleKompendium('markdown')}
                    disabled={loading || !activeName}
                  >
                    {t('kompMarkdown')}
                  </button>
                </div>
              </div>

              {/* Import */}
              <div className="settings-field">
                <label className="settings-label">{t('importCampaign')}</label>
                <div className="settings-help">{t('campaignImportHint')}</div>
                <div className="settings-actions">
                  <button
                    type="button"
                    className="settings-button settings-button--secondary"
                    onClick={handleImport}
                    disabled={loading}
                  >
                    {t('campaignImportButton')}
                  </button>
                </div>
              </div>

              {activeName && <InhalteUebernehmen kampagnen={campaigns} aktiv={activeName} onStatus={setStatus} />}
              {activeName && <KampagneAufraeumen aktiv={activeName} onStatus={setStatus} />}
              {/* Nach dem Senden zu: die Bestätigungen und die Antwort kommen im Chat. */}
              {activeName && <AbenteuerImport key={activeName} kampagne={activeName} onStatus={setStatus} onGesendet={onClose} />}

              {/* Sicherungen */}
              <div className="settings-field">
                <div className="settings-row settings-row--between">
                  <label className="settings-label">{t('backupsLabel', { name: activeName })}</label>
                  <button
                    type="button"
                    className="settings-button settings-button--secondary"
                    onClick={handleBackupNow}
                    disabled={loading || !activeName}
                  >
                    {t('backupNow')}
                  </button>
                </div>
                <div className="settings-help">{t('backupsHint')}</div>
                {backups.length === 0 ? (
                  <div className="settings-help">{t('backupsNone')}</div>
                ) : (
                  <div className="campaign-list campaign-list--backups">
                    {backups.map((b) => (
                      <div key={b.path} className="campaign-item">
                        <span className="campaign-name campaign-name--backup">
                          {new Date(b.mtime).toLocaleString()}
                        </span>
                        <div className="campaign-actions">
                          <button
                            type="button"
                            className="settings-button settings-button--danger"
                            onClick={() => handleRestore(b)}
                            disabled={loading}
                            title={t('backupRestoreTitle')}
                          >
                            {t('backupRestoreAction')}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {status && <div className="settings-status">{status}</div>}
            </div>
          </section>
        </div>

        <footer className="settings-footer">
          <button type="button" className="settings-button" onClick={onClose}>{t('close')}</button>
        </footer>
      </div>
    </div>
  );
}
