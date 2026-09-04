import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';

export default defineConfig({
  plugins: [react()],
  // Relative Asset-Pfade. Die gepackte App lädt index.html per
  // loadFile() über file:// — mit Vites Standard '/' zeigte
  // src="/assets/index.js" dort auf das Wurzelverzeichnis der Platte.
  // Das Fenster öffnete sich, blieb aber leer.
  base: './',
  // Fester Port: der Electron-Hauptprozess laedt im Dev-Modus fest
  // http://localhost:5173 und die CSP erlaubt nur diesen Host. Ohne
  // strictPort weicht Vite bei belegtem Port aus und die App bleibt leer.
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: 'dist/renderer',
    rollupOptions: {
      output: {
        // Bibliotheken vom App-Code trennen. Für die Ladezeit bringt das
        // in einer lokalen Electron-App nichts — die Dateien liegen auf
        // der Platte. Es macht aber die Build-Ausgabe lesbar (man sieht,
        // was der eigene Code wiegt) und hält die Bibliotheks-Bündel über
        // Releases hinweg byte-gleich, solange sich die Abhängigkeiten
        // nicht ändern.
        manualChunks: {
          react: ['react', 'react-dom/client'],
          markdown: ['react-markdown', 'remark-gfm', 'rehype-sanitize'],
        },
      },
    },
  },
});

