import React, { useCallback, useEffect, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { confirmDialog } from './ConfirmDialog.jsx';
import '../styles/settings.css';
import '../styles/campaign.css';

export default function CampaignDialog({ open, onClose, onSwitch }) {
  const t = useT();
  const [campaigns, setCampaigns] = useState([]);
  const [activeName, setActiveName] = useState('');
  const [newName, setNewName] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);

  const ipc = window?.electron?.ipc;

  const load = useCallback(async () => {
    if (!ipc?.invoke) return;
    setLoading(true);
    try {
      const list = await ipc.invoke('campaign:list');
      setCampaigns(Array.isArray(list) ? list : []);
    } catch (err) {
      setStatus(`Fehler: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, [ipc]);

  useEffect(() => {
    if (!open) return;
    setStatus('');
    setNewName('');
    void load();
  }, [open, load]);

  // Listen for campaign switch events from main
  useEffect(() => {
    if (!ipc?.on) return;
    const off = ipc.on('campaign:switched', (name) => {
      setActiveName(name);
      onSwitch?.(name);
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
      await ipc.invoke('campaign:create', newName.trim());
      setNewName('');
      await load();
      setStatus(`Kampagne "${newName.trim()}" erstellt und aktiviert.`);
    } catch (err) {
      setStatus(`Fehler: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, [ipc, newName, load]);

  const handleSwitch = useCallback(async (name) => {
    setLoading(true);
    setStatus('');
    try {
      await ipc.invoke('campaign:switch', name);
      setStatus(`Kampagne "${name}" geladen.`);
    } catch (err) {
      setStatus(`Fehler: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, [ipc]);

  const handleExport = useCallback(async (name) => {
    setStatus('');
    try {
      const res = await ipc.invoke('campaign:export', name);
      if (res?.ok) setStatus(`Exportiert: ${res.path}`);
    } catch (err) {
      setStatus(`Export fehlgeschlagen: ${err.message}`);
    }
  }, [ipc]);

  const handleImport = useCallback(async () => {
    setStatus('');
    try {
      const res = await ipc.invoke('campaign:import');
      if (res?.ok) {
        await load();
        setStatus(`Kampagne "${res.name}" importiert und aktiviert.`);
      }
    } catch (err) {
      setStatus(`Import fehlgeschlagen: ${err.message}`);
    }
  }, [ipc, load]);

  const handleDelete = useCallback(async (name) => {
    const ok = await confirmDialog({
      title: 'Kampagne löschen',
      message: `Kampagne "${name}" wirklich löschen? Diese Aktion kann nicht rückgängig gemacht werden.`,
      confirmLabel: 'Löschen',
      danger: true,
    });
    if (!ok) return;
    setLoading(true);
    setStatus('');
    try {
      await ipc.invoke('campaign:delete', name);
      await load();
      setStatus(`Kampagne "${name}" gelöscht. Aktiv: default.`);
    } catch (err) {
      setStatus(`Fehler: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, [ipc, load]);

  if (!open) return null;

  return (
    <div
      className="settings-overlay"
      role="presentation"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      <div className="settings-dialog campaign-dialog" role="dialog" aria-modal="true" aria-label="Kampagnenverwaltung">
        <header className="settings-header">
          <div>
            <div className="settings-title">Kampagnenverwaltung</div>
            <div className="settings-subtitle">Kampagnen erstellen, wechseln und verwalten</div>
          </div>
          <button type="button" className="settings-close" onClick={onClose} aria-label="Schließen">✕</button>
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
                  <button
                    type="button"
                    className="settings-button settings-button--primary"
                    onClick={handleCreate}
                    disabled={loading || !newName.trim()}
                  >
                    Erstellen
                  </button>
                </div>
              </div>

              {/* Campaign List */}
              <div className="settings-field">
                <div className="settings-label">{t('existingCampaigns')}</div>
                {loading && <div className="settings-help">Lade…</div>}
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
                          title="Kampagne laden"
                        >
                          Laden
                        </button>
                        <button
                          type="button"
                          className="settings-button"
                          onClick={() => handleExport(name)}
                          disabled={loading}
                          title="Kampagne als .db exportieren"
                        >
                          Export
                        </button>
                        {name !== 'default' && (
                          <button
                            type="button"
                            className="settings-button settings-button--danger"
                            onClick={() => handleDelete(name)}
                            disabled={loading}
                            title="Kampagne löschen"
                          >
                            Löschen
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Import */}
              <div className="settings-field">
                <label className="settings-label">{t('importCampaign')}</label>
                <div className="settings-help">Lädt eine .db-Datei und aktiviert sie als neue Kampagne.</div>
                <div className="settings-actions">
                  <button
                    type="button"
                    className="settings-button settings-button--secondary"
                    onClick={handleImport}
                    disabled={loading}
                  >
                    .db-Datei importieren…
                  </button>
                </div>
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
