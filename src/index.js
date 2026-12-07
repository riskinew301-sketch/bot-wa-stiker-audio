import express from 'express';
import pino from 'pino';
import { config } from './config.js';
import { checkAuthDirectory, startWhatsApp } from './whatsapp.js';

const logger = pino({ level: config.logLevel });
const status = {
  connection: 'starting',
  qr: false,
  lastError: null,
  startedAt: new Date().toISOString()
};

const app = express();
app.get('/health', (_request, response) => {
  response.json({
    ok: status.connection === 'open',
    bot: config.botName,
    ...status
  });
});

app.listen(config.port, '127.0.0.1', () => {
  logger.info(`Health endpoint: http://127.0.0.1:${config.port}/health`);
});

await checkAuthDirectory();
await startWhatsApp(status);
