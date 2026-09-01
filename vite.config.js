import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';

export default defineConfig({
  plugins: [react()],
  // Fester Port: der Electron-Hauptprozess laedt im Dev-Modus fest
  // http://localhost:5173 und die CSP erlaubt nur diesen Host. Ohne
  // strictPort weicht Vite bei belegtem Port aus und die App bleibt leer.
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: 'dist/renderer',
  },
});

