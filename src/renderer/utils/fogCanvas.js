// Zeichnet den Nebel (siehe shared/fog.js) auf ein Canvas, das deckungs-
// gleich über dem Kartenbild liegt. Die Durchsichtigkeit für die
// Spielleitung regelt CSS: hier wird immer deckend gezeichnet, sonst
// würden sich überlappende Verdeck-Striche aufaddieren.

const BREITE = 1024;
const FARBE = '#0b0a09';

export function zeichneNebel(canvas, ops, seitenverhaeltnis) {
  if (!canvas || !(seitenverhaeltnis > 0)) return;
  const hoehe = Math.max(1, Math.round(BREITE * seitenverhaeltnis));
  if (canvas.width !== BREITE) canvas.width = BREITE;
  if (canvas.height !== hoehe) canvas.height = hoehe;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = FARBE;
  ctx.fillRect(0, 0, BREITE, hoehe);
  for (const [x, y, r, aufdecken] of ops) {
    ctx.globalCompositeOperation = aufdecken === 1 ? 'destination-out' : 'source-over';
    ctx.beginPath();
    ctx.arc(x * BREITE, y * hoehe, r * BREITE, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
}
