import React, { useState, useEffect, useCallback } from 'react';
import { useT } from '../hooks/useT.js';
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
    setLoading(true);
    try {
      const [sessions, quests, hooks, scenes] = await Promise.all([
        ipc.invoke('sessions:getAll').catch(() => []),
        ipc.invoke('quests:getAll', { status: 'Aktiv' }).catch(() => []),
        ipc.invoke('plotHooks:getAll').catch(() => []),
        ipc.invoke('story:getAll').catch(() => []),
      ]);
      const sorted = (sessions || []).sort((a, b) => (b.session_number || 0) - (a.session_number || 0));
      setLastSession(sorted[0] || null);
      setActiveQuests((quests || []).slice(0, 5));
      setOpenHooks((hooks || []).filter(h => !h.resolved).slice(0, 5));
      const next = (scenes || []).find(s => s.status === 'Geplant' || s.status === 'Aktiv') || null;
      setNextScene(next);
    } catch (e) {
      console.error('DashboardTab load error:', e);
    } finally {
      setLoading(false);
    }
  }, [ipc]);

  useEffect(() => { loadData(); }, [loadData]);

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
        <h1 className="tab-page-title">Dashboard</h1>
        <button type="button" className="dashboard-refresh-btn" onClick={loadData} title={t('dashboardRefresh')}>↻</button>
      </header>

      <div className="dashboard-grid">
        {/* Card: Letzte Session */}
        <div className="dashboard-card">
          <div className="dashboard-card-title">{t('dashboardLastSession')}</div>
          {lastSession ? (
            <div className="dashboard-card-body">
              <div className="dashboard-card-meta">Session #{lastSession.session_number} · {lastSession.date || '?'}</div>
              {lastSession.summary && (
                <p className="dashboard-card-text">{lastSession.summary.slice(0, 200)}{lastSession.summary.length > 200 ? '…' : ''}</p>
              )}
              {lastSession.cliffhanger && (
                <div className="dashboard-card-cliffhanger">
                  <span className="dashboard-card-label">{t('cliffhangerLabel')}</span> {lastSession.cliffhanger}
                </div>
              )}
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
              <div className="dashboard-card-meta">Akt {nextScene.act} · Kapitel {nextScene.chapter} · {nextScene.status}</div>
              <p className="dashboard-card-item-title">{nextScene.title}</p>
              {nextScene.description && (
                <p className="dashboard-card-text">{nextScene.description.slice(0, 160)}{nextScene.description.length > 160 ? '…' : ''}</p>
              )}
            </div>
          ) : (
            <div className="dashboard-card-empty">{t('noNextScene')}</div>
          )}
        </div>
      </div>
    </section>
  );
}
