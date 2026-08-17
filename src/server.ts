import dotenv from 'dotenv';
dotenv.config();

import { createApp } from './app';
import { db } from './db/store';
import { seedDatabase } from './seed';
import { scheduler } from './scheduler/durableQueue';

const PORT = process.env.PORT || 3000;
const app = createApp();

// Auto-seed if database is empty on boot
if (db.getBlogPosts().length === 0) {
  seedDatabase();
}

// Start the Durable Background Worker
scheduler.start(1000);

const server = app.listen(PORT, () => {
  console.log('=======================================================');
  console.log('🚀 FLYRANK SOCIAL MEDIA STUDIO IS RUNNING');
  console.log('=======================================================');
  console.log(`🌐 Web UI & Dashboard:       http://localhost:${PORT}`);
  console.log(`📡 REST API Base:            http://localhost:${PORT}/api`);
  console.log(`🛡️ Fake Platform Simulator:  http://localhost:${PORT}/api/fake-platform`);
  console.log(`📬 Webhook Ingestion:        http://localhost:${PORT}/webhook/social-delivery`);
  console.log(`📊 Live Probes Status:       http://localhost:${PORT}/api/system/probes`);
  console.log('=======================================================');
});

// Graceful shutdown handling
process.on('SIGTERM', () => {
  console.log('[Server] SIGTERM received. Shutting down gracefully...');
  scheduler.stop();
  server.close(() => {
    console.log('[Server] Closed remaining connections.');
    process.exit(0);
  });
});
