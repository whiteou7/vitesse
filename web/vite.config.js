import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import basicSsl from '@vitejs/plugin-basic-ssl'

export default defineConfig({
  // Phones only allow camera access over https, so serve https on the LAN
  // and proxy /api to the Flask server (avoids mixed-content blocking).
  plugins: [vue(), basicSsl()],
  server: {
    host: true,
    proxy: {
      '/api': 'http://localhost:5002',
    },
  },
})
