import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

const COUNTER_API_URL = 'http://127.0.0.1:4010';
const SESSION_COOKIE = 'SESSION';
// Session de dev posée par le proxy : aucun écran de connexion n'existe dans le périmètre du TP.
// DEV_SESSION=essai-preparateur pour jouer le préparateur. Le proxy n'existe qu'en dev.
const DEFAULT_DEV_SESSION = 'essai';
const devSession = process.env.DEV_SESSION ?? DEFAULT_DEV_SESSION;
const ME_PATH = '/api/comptoir/moi';
const PRESCRIPTION_ACTIONS_PATH = '/api/comptoir/ordonnances/';

// Variables de dev pour jouer les cas Prism depuis le navigateur, sans toucher au code :
// PRISM_PREFER (ex. "code=404") s'applique à tous les POST ;
// PRISM_DISPENSE_PREFER (ex. "code=410, example=annulee") remplace PRISM_PREFER pour la délivrance
// et la demande de validation seulement : sans elle, l'erreur toucherait déjà la recherche et
// l'écran 4 resterait inaccessible ;
// PRISM_ROLE (ex. "preparateur") choisit l'exemple de GET /api/comptoir/moi.
const prismPrefer = process.env.PRISM_PREFER;
const prismDispensePrefer = process.env.PRISM_DISPENSE_PREFER;
const prismRole = process.env.PRISM_ROLE;

function preferForPost(url: string | undefined): string | undefined {
  const isPrescriptionAction = url?.startsWith(PRESCRIPTION_ACTIONS_PATH) ?? false;
  return (isPrescriptionAction ? prismDispensePrefer : undefined) ?? prismPrefer;
}

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: COUNTER_API_URL,
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyRequest, request) => {
            const hasSession = request.headers.cookie?.includes(`${SESSION_COOKIE}=`) ?? false;
            if (!hasSession) {
              proxyRequest.setHeader('Cookie', `${SESSION_COOKIE}=${devSession}`);
            }
            const postPrefer = preferForPost(request.url);
            if (postPrefer && request.method === 'POST') {
              proxyRequest.setHeader('Prefer', postPrefer);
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
