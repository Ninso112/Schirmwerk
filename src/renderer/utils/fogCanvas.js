// Zeichnet den Nebel (siehe shared/fog.js) auf ein Canvas, das deckungs-
// gleich über dem Kartenbild liegt. Die Durchsichtigkeit für die
// Spielleitung regelt CSS: hier wird immer deckend gezeichnet, sonst
// würden sich überlappende Verdeck-Striche aufaddieren.

const BREITE = 1024;
const FARBE = '#0b0a09';

function tupfer(ctx, ops, hoehe) {
  for (const [x, y, r, aufdecken] of ops) {
    ctx.globalCompositeOperation = aufdecken === 1 ? 'destination-out' : 'source-over';
    ctx.beginPath();
    ctx.arc(x * BREITE, y * hoehe, r * BREITE, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
}

/** Canvas passend machen; liefert Kontext und Höhe, oder null. */
function vorbereiten(canvas, seitenverhaeltnis) {
  if (!canvas || !(seitenverhaeltnis > 0)) return null;
  const hoehe = Math.max(1, Math.round(BREITE * seitenverhaeltnis));
  let neu = false;
  if (canvas.width !== BREITE) { canvas.width = BREITE; neu = true; }
  if (canvas.height !== hoehe) { canvas.height = hoehe; neu = true; }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = FARBE;
  return { ctx, hoehe, neu };
}

export function zeichneNebel(canvas, ops, seitenverhaeltnis) {
  const v = vorbereiten(canvas, seitenverhaeltnis);
  if (!v) return;
  v.ctx.globalCompositeOperation = 'source-over';
  v.ctx.fillRect(0, 0, BREITE, v.hoehe);
  tupfer(v.ctx, ops, v.hoehe);
}

/**
 * Nur weitere Tupfer auf den schon gezeichneten Stand. Spätere Tupfer
 * liegen immer über früheren — das Ergebnis ist dasselbe wie ein
 * vollständiges Neuzeichnen, das bei 5000 Tupfern 60 ms je Mausbewegung
 * kostete. Liefert false, wenn das Canvas neu angelegt werden musste
 * (dann bitte vollständig zeichnen).
 */
export function zeichneNebelDazu(canvas, neueOps, seitenverhaeltnis) {
  const v = vorbereiten(canvas, seitenverhaeltnis);
  if (!v || v.neu) return false;
  tupfer(v.ctx, neueOps, v.hoehe);
  return true;
}
