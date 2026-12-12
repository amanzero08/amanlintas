import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createApiApp } from './server/apiApp.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = createApiApp();
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: !hmrDisabled,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexPath = path.join(distDir, 'index.html');
    if (!fs.existsSync(indexPath)) {
      console.error(
        'Folder dist belum ada. Jalankan `npm run build` terlebih dahulu sebelum `npm start`.'
      );
      process.exit(1);
    }
    const rawAppUrl = process.env.APP_URL?.trim().replace(/\/+$/, '');
    const publicBaseUrl = rawAppUrl && rawAppUrl !== 'MY_APP_URL' ? rawAppUrl : '';
    let cachedIndexHtml: string | null = null;

    const serveIndexHtml = (_req: express.Request, res: express.Response) => {
      if (!publicBaseUrl) {
        return res.sendFile(indexPath);
      }
      if (!cachedIndexHtml) {
        const html = fs.readFileSync(indexPath, 'utf-8');
        cachedIndexHtml = html.replace(
          /content="\/og-image\.png"/g,
          `content="${publicBaseUrl}/og-image.png"`
        );
      }
      res.type('html').send(cachedIndexHtml);
    };

    app.get('/', serveIndexHtml);
    app.use(express.static(distDir));
    app.get('*', serveIndexHtml);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Amanlintas server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
