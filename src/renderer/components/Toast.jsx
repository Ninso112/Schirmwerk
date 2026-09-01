import React, { useState, useEffect } from 'react';
import '../styles/toast.css';

export default function Toast() {
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    // Timer merken und beim Unmount abräumen, sonst feuert der Ablauf noch
    // auf eine nicht mehr gemountete Komponente.
    const timers = new Set();
    const handler = (e) => {
      const toast = e.detail;
      setToasts(prev => [...prev, toast]);
      const timerId = setTimeout(() => {
        timers.delete(timerId);
        setToasts(prev => prev.filter(t => t.id !== toast.id));
      }, 3000);
      timers.add(timerId);
    };
    window.addEventListener('sw:toast', handler);
    return () => {
      window.removeEventListener('sw:toast', handler);
      for (const id of timers) clearTimeout(id);
      timers.clear();
    };
  }, []);

  if (!toasts.length) return null;

  return (
    <div className="toast-container" aria-live="polite">
      {toasts.map(t => (
        <div key={t.id} className={`toast toast--${t.type}`}>
          {t.message}
        </div>
      ))}
    </div>
  );
}
