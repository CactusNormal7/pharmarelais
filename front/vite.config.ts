import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

const COUNTER_MOCK_URL = 'http://127.0.0.1:4010';
const ME_PATH = '/api/comptoir/moi';

// Variables de dev pour jouer les cas Prism depuis le navigateur, sans toucher au code :
// PRISM_PREFER (ex. "code=409, example=tropTot") s'applique aux POST,
// PRISM_ROLE (ex. "preparateur") choisit l'exemple de GET /api/comptoir/moi.
const prismPrefer = process.env.PRISM_PREFER;
const prismRole = process.env.PRISM_ROLE;

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: COUNTER_MOCK_URL,
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyRequest, request) => {
            if (prismPrefer && request.method === 'POST') {
              proxyRequest.setHeader('Prefer', prismPrefer);
            }
            if (prismRole && request.method === 'GET' && request.url === ME_PATH) {
              proxyRequest.setHeader('Prefer', `example=${prismRole}`);
            }
          });
        },
      },
    },
  },
});
