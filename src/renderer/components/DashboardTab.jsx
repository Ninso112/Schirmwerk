import React, { useState, useEffect, useCallback } from 'react';
import { useT } from '../hooks/useT.js';
import { ladeUeberblick } from '../utils/ueberblick.js';
import KalenderKarte from './KalenderKarte.jsx';
import SpotlightKarte from './SpotlightKarte.jsx';
import AnsehenKarte from './AnsehenKarte.jsx';
import SicherheitKarte from './SicherheitKarte.jsx';
import { frageKi, recapAuftrag } from '../utils/kiAuftrag.js';
import '../styles/dashboard.css';

export default function DashboardTab() {
  const t = useT();
  const [lastSession, setLastSession] = useState(null);
  const [activeQuests, setActiveQuests] = useState([]);
  const [openHooks, setOpenHooks] = useState([]);
  const [nextScene, setNextScene] = useState(null);
  const [loading, setLoading] = useState(true);

  const ipc = window?.electron?.ipc;

  const loadData = useCallback(async () => {
    if (!ipc?.invoke) return;
    // Kein setLoading(true) beim Nachladen: sonst verschwand das ganze
    // Dashboard nach jeder KI-Änderung kurz hinter "Lade…" — und mit ihm
    // halb getippte Eingaben wie das Wetter. Der Ladehinweis gilt nur für
    // das erste Laden (Anfangswert).
    try {
      const u = await ladeUeberblick(ipc);
      setLastSession(u.letzteSitzung);
      setActiveQuests(u.aktiveQuests.slice(0, 5));
      setOpenHooks(u.offeneHooks.slice(0, 5));
      setNextScene(u.naechsteSzene);
    } catch (e) {
      console.error('DashboardTab load error:', e);
    } finally {
      setLoading(false);
    }
  }, [ipc]);

  useEffect(() => { loadData(); }, [loadData]);
  // Nach Strg+Z oder einer KI-Änderung neu aufbauen — auch die Karten.
  const [stand, setStand] = useState(0);
  useEffect(() => {
    const neu = () => { loadData(); setStand((n) => n + 1); };
    window.addEventListener('schirmwerk:undo', neu);
    return () => window.removeEventListener('schirmwerk:undo', neu);
  }, [loadData]);

  if (loading) {
    return (
      <section className="tab-page dashboard-tab">
        <header className="dashboard-header">
          <h1 className="tab-page-title">{t('dashboardTitle')}</h1>
        </header>
        <div className="dashboard-loading">{t('loading')}</div>
      </section>
    );
  }

  return (
    <section className="tab-page dashboard-tab">
      <header className="dashboard-header">
        <h1 className="tab-page-title">{t('dashboardTitle')}</h1>
        <button type="button" className="dashboard-refresh-btn" onClick={loadData} title={t('dashboardRefresh')}>↻</button>
      </header>

      <div className="dashboard-grid">
        {/* Card: Letzte Session */}
        <div className="dashboard-card">
          <div className="dashboard-card-title">{t('dashboardLastSession')}</div>
          {lastSession ? (
            <div className="dashboard-card-body">
              <div className="dashboard-card-meta">{t('sessionTitle', { n: lastSession.session_number })} · {lastSession.date || '?'}</div>
              {lastSession.summary && (
                <p className="dashboard-card-text">{lastSession.summary.slice(0, 200)}{lastSession.summary.length > 200 ? '…' : ''}</p>
              )}
              {lastSession.cliffhanger && (
                <div className="dashboard-card-cliffhanger">
                  <span className="dashboard-card-label">{t('cliffhangerLabel')}</span> {lastSession.cliffhanger}
                </div>
              )}
              <div className="dashboard-kal-actions">
                <button type="button" className="dashboard-kal-btn" onClick={() => frageKi(recapAuftrag(t))} title={t('recapPlayersTitle')}>
                  {t('recapPlayers')}
                </button>
              </div>
            </div>
          ) : (
            <div className="dashboard-card-empty">{t('noSessionsYet')}</div>
          )}
        </div>

        {/* Card: Aktive Quests */}
        <div className="dashboard-card">
          <div className="dashboard-card-title">{t('dashboardActiveQuests')}</div>
          {activeQuests.length > 0 ? (
            <div className="dashboard-card-body">
              {activeQuests.map(q => (
                <div key={q.id} className="dashboard-card-item">
                  <span className={`quest-priority-badge quest-priority-badge--${(q.priority || 'Normal').toLowerCase()}`}>{q.priority || 'Normal'}</span>
                  <span className="dashboard-card-item-title">{q.title}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="dashboard-card-empty">{t('dashboardNoQuests')}</div>
          )}
        </div>

        {/* Card: Offene Plot-Hooks */}
        <div className="dashboard-card">
          <div className="dashboard-card-title">{t('dashboardOpenHooks')}</div>
          {openHooks.length > 0 ? (
            <div className="dashboard-card-body">
              {openHooks.map(h => (
                <div key={h.id} className="dashboard-card-item">
                  <span className="dashboard-card-dot">•</span>
                  <span className="dashboard-card-item-title">{h.description}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="dashboard-card-empty">{t('dashboardNoHooks')}</div>
          )}
        </div>

        {/* Card: Nächste Szene */}
        <div className="dashboard-card">
          <div className="dashboard-card-title">{t('dashboardNextScene')}</div>
          {nextScene ? (
            <div className="dashboard-card-body">
              <div className="dashboard-card-meta">{t('actChapter', { act: nextScene.act, chapter: nextScene.chapter })} · {nextScene.status}</div>
              <p className="dashboard-card-item-title">{nextScene.title}</p>
              {nextScene.description && (
                <p className="dashboard-card-text">{nextScene.description.slice(0, 160)}{nextScene.description.length > 160 ? '…' : ''}</p>
              )}
            </div>
          ) : (
            <div className="dashboard-card-empty">{t('noNextScene')}</div>
          )}
        </div>

        <AnsehenKarte key={`ansehen-${stand}`} />

        <SpotlightKarte key={`spot-${stand}`} />

        <SicherheitKarte />

        <KalenderKarte />
      </div>
    </section>
  );
}
