import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, '..');
const asNumber = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const resolveProjectPath = (value) => {
  if (!value) return undefined;
  return path.isAbsolute(value) ? value : path.join(projectRoot, value);
};

export const config = Object.freeze({
  botName: process.env.BOT_NAME || 'Flowia Style Bot',
  port: asNumber(process.env.PORT, 3000),
  prefix: (process.env.PREFIX || '!').slice(0, 1),
  authDir: resolveProjectPath(process.env.AUTH_DIR || 'auth'),
  defaultAudio: resolveProjectPath(process.env.DEFAULT_AUDIO || 'media/default-audio.ogg'),
  maxStickerSeconds: asNumber(process.env.MAX_STICKER_SECONDS, 15),
  maxStickerBytes: asNumber(process.env.MAX_STICKER_BYTES, 5 * 1024 * 1024),
  maxAudioSeconds: asNumber(process.env.MAX_AUDIO_SECONDS, 15),
  logLevel: process.env.LOG_LEVEL || 'info'
});

export { projectRoot };
