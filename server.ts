import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import healthHandler from './api/health.js';
import loginHandler from './api/login.js';
import meHandler from './api/me.js';
import adminSummaryHandler from './api/admin/summary.js';
import adminUsersHandler from './api/admin-users.js';
import installersHandler from './api/installers.js';
import notifyHandler from './api/notify.js';
import woAdminHandler from './api/wo-admin.js';
import chatMessagesHandler from './api/chat-messages.js';
import reverseGeocodeHandler from './api/reverse-geocode.js';
import { sendJson, type ApiRequest, type ApiResponse } from './api/_lib/authGuard.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  const wrap =
    (handler: (req: ApiRequest, res: ApiResponse) => void | Promise<void>) =>
    async (req: Request, res: Response) => {
      try {
        await handler(req as unknown as ApiRequest, res as unknown as ApiResponse);
      } catch (err) {
        console.error('Unhandled API error:', err instanceof Error ? err.message : 'Unknown error');
        if (!res.headersSent) {
          sendJson(res as unknown as ApiResponse, 500, {
            error: 'Terjadi kesalahan internal pada server.',
          });
        }
      }
    };

  // Endpoint /api/* identik dengan handler fungsi serverless Vercel
  app.all('/api/health', wrap(healthHandler));
  app.all('/api/login', wrap(loginHandler));
  app.all('/api/me', wrap(meHandler));
  app.all('/api/admin/summary', wrap(adminSummaryHandler));
  app.all('/api/admin-users', wrap(adminUsersHandler));
  app.all('/api/installers', wrap(installersHandler));
  app.all('/api/notify', wrap(notifyHandler));
  app.all('/api/wo-admin', wrap(woAdminHandler));
  app.all('/api/chat-messages', wrap(chatMessagesHandler));
  app.all('/api/reverse-geocode', wrap(reverseGeocodeHandler));

  app.all('/api/*', (_req: Request, res: Response) => {
    sendJson(res as unknown as ApiResponse, 404, {
      error: 'Endpoint API tidak ditemukan.',
    });
  });

  // Pastikan file WebAssembly selalu dikirim dengan MIME type yang benar
  app.use((req: Request, res: Response, next) => {
    if (req.path.endsWith('.wasm')) {
      res.setHeader('Content-Type', 'application/wasm');
    }
    next();
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    const publicMediapipeDir = path.resolve(__dirname, 'public', 'mediapipe');
    const mpWasmNodeDir = path.resolve(
      __dirname,
      'node_modules',
      '@mediapipe',
      'tasks-vision',
      'wasm',
    );
    app.use('/mediapipe', (req: Request, res: Response, next) => {
      const relPath = req.path.replace(/^\/+/, '');
      const publicAsset = path.resolve(publicMediapipeDir, relPath);
      if (
        publicAsset.startsWith(`${publicMediapipeDir}${path.sep}`) &&
        fs.existsSync(publicAsset) &&
        fs.statSync(publicAsset).isFile()
      ) {
        next();
        return;
      }

      const wasmMatch = /^wasm\/([a-zA-Z0-9._-]+\.(?:wasm|js))$/.exec(relPath);
      if (wasmMatch) {
        const nodeAsset = path.resolve(mpWasmNodeDir, wasmMatch[1]);
        if (
          nodeAsset.startsWith(`${mpWasmNodeDir}${path.sep}`) &&
          fs.existsSync(nodeAsset) &&
          fs.statSync(nodeAsset).isFile()
        ) {
          if (nodeAsset.endsWith('.wasm')) {
            res.setHeader('Content-Type', 'application/wasm');
          } else {
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          }
          res.sendFile(nodeAsset);
          return;
        }
      }

      res.status(404).end();
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.wasm')) {
            res.setHeader('Content-Type', 'application/wasm');
          }
        },
      }),
    );
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/mediapipe/')) {
        res.status(404).end();
        return;
      }
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build dist/index.html belum tersedia.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`MoraJaws server berjalan pada port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Gagal menjalankan server:', err);
  process.exit(1);
});
