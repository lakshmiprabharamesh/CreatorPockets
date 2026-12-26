import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  worker: {
    format: 'es',
  },
  // Avoid a first-use dev server reload when an inference worker starts.
  optimizeDeps: { include: ['@huggingface/transformers'] },
  plugins: [react()],
})
