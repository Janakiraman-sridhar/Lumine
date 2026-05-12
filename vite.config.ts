import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Required for Capacitor: relative base so assets load in native WebView
  base: './',
  server: {
    host: true,
    port: 5173,
    watch: {
      ignored: ['**/tts-server/**', '**/.venv/**'],
    },
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  optimizeDeps: {
    include: ['epubjs', 'pdfjs-dist'],
    exclude: ['onnxruntime-web'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'pdf-worker': ['pdfjs-dist'],
          'epub': ['epubjs'],
          'ui': ['framer-motion', 'lucide-react'],
        },
      },
    },
  },
})
