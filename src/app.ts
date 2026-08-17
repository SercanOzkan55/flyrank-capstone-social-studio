import express from 'express';
import cors from 'cors';
import path from 'path';
import { createFakePlatformRouter } from './fake-platform/server';
import { createApiRouter } from './routes/api';
import { createWebhookRouter } from './routes/webhook';

export function createApp(): express.Application {
  const app = express();

  app.use(cors());

  // Capture raw body for timing-safe HMAC webhook signature verification
  app.use(
    express.json({
      verify: (req, res, buf) => {
        (req as any).rawBody = buf.toString('utf8');
      },
    })
  );
  app.use(express.urlencoded({ extended: true }));

  // Serve Dashboard UI from public directory
  const publicDir = path.resolve(__dirname, '../public');
  app.use(express.static(publicDir));

  // Mount Route Modules
  app.use('/api/fake-platform', createFakePlatformRouter());
  app.use('/api', createApiRouter());
  app.use('/webhook', createWebhookRouter());

  // Health Check
  app.get('/health', (req, res) => {
    res.json({
      status: 'healthy',
      service: 'flyrank-capstone-social-studio',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    });
  });

  return app;
}
