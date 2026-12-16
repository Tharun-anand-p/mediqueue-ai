import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

/**
 * One codebase, three apps. The build mode picks which:
 *
 *   npm run dev:patient    -> http://localhost:5173   (also the Android app)
 *   npm run dev:reception  -> http://localhost:5174
 *   npm run dev:host       -> http://localhost:5175
 *
 *   npm run build:patient | build:reception | build:host  -> dist/<app>
 *
 * Any other mode (plain `vite`, `vite build`) is the patient app.
 */
const ROOTS = {
  patient: './src/apps/patient/PatientRoot.jsx',
  reception: './src/apps/staff/ReceptionRoot.jsx',
  host: './src/apps/staff/HostRoot.jsx',
}

const APPS = {
  patient: {
    port: 5173,
    title: 'MediQueue AI',
    description:
      'Speak your symptom in your own language, find the right department and the government hospital you will be seen at soonest, and book a token before you leave home.',
    pwa: true,
  },
  reception: {
    port: 5174,
    title: 'MediQueue Reception',
    description: 'Hospital desk console for MediQueue AI: today\u2019s queues, walk-in tokens and doctor availability.',
    pwa: false,
  },
  host: {
    port: 5175,
    title: 'MediQueue Host admin',
    description: 'Approve hospitals joining MediQueue AI and watch the network.',
    pwa: false,
  },
}

export default defineConfig(({ mode }) => {
  const app = APPS[mode] ? mode : 'patient'
  const cfg = APPS[app]

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'mediqueue-app-html',
        transformIndexHtml(html) {
          let out = html
            .replace(/<title>.*<\/title>/, `<title>${cfg.title}</title>`)
            .replace(/(<meta\s+name="description"\s+content=")[^"]*(")/, `$1${cfg.description}$2`)
          if (cfg.pwa) {
            out = out.replace(
              '</head>',
              '    <link rel="manifest" href="/manifest.webmanifest" />\n' +
                '    <link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png" />\n' +
                '    <link rel="apple-touch-icon" href="/icons/icon-192.png" />\n' +
                '    <meta name="apple-mobile-web-app-capable" content="yes" />\n' +
                '  </head>',
            )
          } else {
            out = out.replace('</head>', '    <link rel="icon" type="image/svg+xml" href="/icons/icon.svg" />\n  </head>')
          }
          return out
        },
      },
    ],
    resolve: {
      alias: {
        'virtual:mediqueue-root': fileURLToPath(new URL(ROOTS[app], import.meta.url)),
      },
    },
    define: {
      'import.meta.env.VITE_APP': JSON.stringify(app),
    },
    build: {
      outDir: `dist/${app}`,
      emptyOutDir: true,
    },
    server: {
      port: cfg.port,
      strictPort: true,
      // The backend runs on 8000. Proxying keeps the frontend origin-relative,
      // so phones on the same network reach the API without any config.
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:8000',
          changeOrigin: true,
        },
      },
    },
    preview: { port: cfg.port },
  }
})
