import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { config } from './config.js';

const MAX_STICKER_BYTES = config.maxStickerBytes;
export const MAX_WHATSAPP_STICKER_BYTES = 500 * 1024;

function formatBytes(bytes) {
  if (bytes % (1024 * 1024) === 0) return `${bytes / (1024 * 1024)} MiB`;
  if (bytes % 1024 === 0) return `${bytes / 1024} KiB`;
  return `${bytes} byte`;
}

export const mediaExtension = (mimetype = '') => {
  const type = mimetype.split(';', 1)[0].toLowerCase();
  const map = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'video/mp4': '.mp4',
    'video/3gpp': '.3gp',
    'video/webm': '.webm',
    'audio/ogg': '.ogg',
    'audio/mpeg': '.mp3',
    'audio/mp4': '.m4a',
    'audio/wav': '.wav',
    'audio/x-wav': '.wav'
  };
  return map[type] || '.bin';
};

export const isAnimatedMedia = (mimetype = '') => {
  const type = mimetype.split(';', 1)[0].toLowerCase();
  return type.startsWith('video/') || type === 'image/gif';
};

export const isWebp = (buffer) => Buffer.isBuffer(buffer)
  && buffer.length >= 12
  && buffer.toString('ascii', 0, 4) === 'RIFF'
  && buffer.toString('ascii', 8, 12) === 'WEBP';

export const isOpusOgg = (buffer) => Buffer.isBuffer(buffer)
  && buffer.length > 64
  && buffer.toString('ascii', 0, 4) === 'OggS'
  && buffer.subarray(0, 256).includes('OpusHead');

function runProcess(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], timeout: 45_000, killSignal: 'SIGKILL' });
    const output = [];
    let errorText = '';

    child.stdout.on('data', (chunk) => output.push(chunk));
    child.stderr.on('data', (chunk) => { errorText += chunk.toString(); });
    child.on('error', (error) => {
      if (error.code === 'ENOENT') {
        reject(new Error(`${path.basename(command)} tidak ditemukan. Pastikan FFmpeg dan FFprobe tersedia di PATH.`));
        return;
      }
      reject(error);
    });
    child.on('close', (code) => {
      if (code === 0) {
        resolve(Buffer.concat(output));
      } else {
        reject(new Error(`${path.basename(command)} gagal: ${errorText.trim().slice(0, 300) || `exit ${code}`}`));
      }
    });
  });
}

async function withTempInput(buffer, mimetype, callback) {
  const base = await fs.mkdtemp(path.join(process.env.TMPDIR || os.tmpdir(), 'flowia-style-'));
  const extension = mediaExtension(mimetype);
  const input = path.join(base, `input${extension}`);
  try {
    await fs.writeFile(input, buffer);
    return await callback(input, base);
  } finally {
    await fs.rm(base, { recursive: true, force: true });
  }
}

async function writeAndReadFfmpeg(input, output, args) {
  const outputBuffer = await runProcess('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args, output]);
  if (outputBuffer.length) return outputBuffer;
  return fs.readFile(output);
}

export async function toStickerBuffer(buffer, mimetype, {
  maxSeconds = config.maxStickerSeconds,
  maxBytes = MAX_STICKER_BYTES
} = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new Error('Media kosong.');
  if (isWebp(buffer)) {
    if (buffer.length > maxBytes) throw new Error(`Stiker WebP terlalu besar (batas ${formatBytes(maxBytes)}).`);
    return buffer;
  }

  return withTempInput(buffer, mimetype, async (input, base) => {
    const output = path.join(base, 'sticker.webp');
    const animated = isAnimatedMedia(mimetype);
    const attempts = animated
      ? [
          { fps: 12, quality: 45, size: 512, compression: 2 },
          { fps: 10, quality: 35, size: 448, compression: 2 },
          { fps: 8, quality: 24, size: 384, compression: 2 },
          { fps: 6, quality: 16, size: 320, compression: 1 },
          { fps: 5, quality: 10, size: 256, compression: 1 }
      ]
      : [
          { quality: 80, size: 512, compression: 4 },
          { quality: 55, size: 512, compression: 3 },
          { quality: 30, size: 512, compression: 2 },
          { quality: 20, size: 384, compression: 2 }
        ];

    for (const attempt of attempts) {
      const attemptFilter = animated
        ? `fps=${attempt.fps},scale=${attempt.size}:${attempt.size}:force_original_aspect_ratio=decrease,pad=${attempt.size}:${attempt.size}:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=yuva420p`
        : `scale=${attempt.size}:${attempt.size}:force_original_aspect_ratio=decrease,pad=${attempt.size}:${attempt.size}:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=yuva420p`;
      const args = [
        '-i', input,
        ...(animated ? ['-t', String(maxSeconds)] : ['-frames:v', '1']),
        '-an', '-vf', attemptFilter, '-c:v', 'libwebp', '-q:v', String(attempt.quality),
        '-compression_level', String(attempt.compression)
      ];
      if (animated) args.push('-loop', '0');
      args.push('-f', 'webp');

      // WebP muxer must seek to patch RIFF size, so write to a file instead of a pipe.
      const converted = await writeAndReadFfmpeg(input, output, args);
      if (converted.length <= maxBytes) return converted;
    }
    const kind = animated ? 'Video' : 'Gambar';
    throw new Error(`${kind} masih melebihi batas ${formatBytes(maxBytes)} setelah dikonversi. Coba video lebih sederhana atau lebih pendek.`);
  });
}

async function encodeAudioInput(input, maxSeconds) {
  const output = await runProcess('ffmpeg', [
    '-i', input,
    '-vn',
    '-map', '0:a:0',
    '-t', String(maxSeconds),
    '-af', 'aresample=48000:async=1:first_pts=0',
    '-c:a', 'libopus',
    '-b:a', '48k',
    '-vbr', 'on',
    '-ac', '1',
    '-ar', '48000',
    '-application', 'audio',
    '-avoid_negative_ts', 'make_zero',
    '-f', 'ogg',
    'pipe:1'
  ]);
  if (!output.length) throw new Error('Audio tidak menghasilkan data.');
  return output;
}

export async function toOpusOgg(buffer, mimetype, { maxSeconds = config.maxAudioSeconds } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new Error('Audio kosong.');
  // Re-encode existing Opus too: its actual duration may exceed our cap.
  return withTempInput(buffer, mimetype, (input) => encodeAudioInput(input, maxSeconds));
}

export async function extractAudioFromVideo(buffer, mimetype, { maxSeconds = config.maxAudioSeconds } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new Error('Video kosong.');
  return withTempInput(buffer, mimetype, async (input) => {
    const audioStreams = await runProcess('ffprobe', [
      '-v', 'error',
      '-select_streams', 'a:0',
      '-show_entries', 'stream=index',
      '-of', 'csv=p=0',
      input
    ]);
    if (!audioStreams.toString().trim()) return null;
    return encodeAudioInput(input, maxSeconds);
  });
}

export async function probeDurationSeconds(buffer, mimetype) {
  return withTempInput(buffer, mimetype, async (input) => {
    const base = await fs.mkdtemp(path.join(process.env.TMPDIR || os.tmpdir(), 'flowia-probe-'));
    const result = path.join(base, `${crypto.randomUUID()}.txt`);
    try {
      const output = await runProcess('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', input]);
      const value = Number.parseFloat(output.toString().trim());
      return Number.isFinite(value) ? Math.max(1, Math.round(value)) : undefined;
    } catch {
      return undefined;
    } finally {
      await fs.rm(result, { force: true }).catch(() => {});
      await fs.rm(base, { recursive: true, force: true }).catch(() => {});
    }
  });
}

export async function readDefaultAudio(filePath) {
  return fs.readFile(filePath);
}
