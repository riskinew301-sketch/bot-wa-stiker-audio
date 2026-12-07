import fs from 'node:fs/promises';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import {
  Browsers,
  DisconnectReason,
  downloadContentFromMessage,
  getContentType,
  makeCacheableSignalKeyStore,
  makeWASocket,
  normalizeMessageContent,
  useMultiFileAuthState
} from '@pontalabs/baileys';
import { config } from './config.js';
import { getHelpText, parseCommand } from './commands.js';
import {
  extractAudioFromVideo,
  MAX_WHATSAPP_STICKER_BYTES,
  probeDurationSeconds,
  readDefaultAudio,
  toOpusOgg,
  toStickerBuffer
} from './media.js';

import { collectLimited } from './limits.js';
import { PendingAudio } from './pending.js';
const pending = new PendingAudio();
const logger = pino({ level: config.logLevel });

function messageText(content) {
  if (!content) return '';
  return content.conversation
    || content.extendedTextMessage?.text
    || content.imageMessage?.caption
    || content.videoMessage?.caption
    || content.documentMessage?.caption
    || '';
}

function contextInfo(content) {
  return content?.extendedTextMessage?.contextInfo
    || content?.imageMessage?.contextInfo
    || content?.videoMessage?.contextInfo
    || content?.audioMessage?.contextInfo
    || content?.documentMessage?.contextInfo
    || content?.stickerMessage?.contextInfo;
}

function quotedContent(content) {
  const quoted = contextInfo(content)?.quotedMessage;
  return quoted ? normalizeMessageContent(quoted) : null;
}

export function mediaDescriptor(content) {
  if (!content) return null;
  const type = getContentType(content);
  const table = {
    imageMessage: { kind: 'image', node: content.imageMessage },
    videoMessage: { kind: 'video', node: content.videoMessage },
    audioMessage: { kind: 'audio', node: content.audioMessage },
    stickerMessage: { kind: 'sticker', node: content.stickerMessage }
  };
  const selected = table[type];
  if (!selected) return null;
  return {
    ...selected,
    mimetype: selected.node.mimetype || (selected.kind === 'image' ? 'image/jpeg' : `${selected.kind}/mp4`)
  };
}

async function downloadMedia(descriptor) {
  const category = descriptor.kind === 'sticker' ? 'sticker' : descriptor.kind;
  const stream = await downloadContentFromMessage(descriptor.node, category);
  return collectLimited(stream);
}

async function reply(sock, jid, text, quoted) {
  await sock.sendMessage(jid, { text }, { quoted });
}

async function handleCommand(sock, message) {
  const normalized = normalizeMessageContent(message.message);
  const current = mediaDescriptor(normalized);
  let command = parseCommand(messageText(normalized), config.prefix);
  const jid = message.key.remoteJid;
  if (!jid || jid === 'status@broadcast') return;
  const senderKey = `${jid}:${message.key.participant || jid}`;
  let pendingVisual;
  if (!command && current?.kind === 'audio') {
    pendingVisual = pending.take(senderKey);
    if (pendingVisual) command = { name:'soundsticker', args:'' };
  }
  if (!command) return;
  if (command.name === 'cancel') {
    pending.cancel(senderKey);
    await reply(sock,jid,'Pilihan media dibatalkan.',message);
    return;
  }

  if (command.name === 'help' || command.name === 'menu') {
    await reply(sock, jid, getHelpText(config.prefix), message);
    return;
  }

  const quoted = quotedContent(normalized);
  const quotedMedia = pendingVisual || mediaDescriptor(quoted);

  if (command.name === 'sticker' || command.name === 's') {
    const visual = current?.kind === 'image' || current?.kind === 'video' || current?.kind === 'sticker'
      ? current
      : quotedMedia;
    if (!visual || visual.kind === 'audio') {
      await reply(sock, jid, `Kirim/reply foto atau video dengan ${config.prefix}sticker.`, message);
      return;
    }

    const input = await downloadMedia(visual);
    const sticker = await toStickerBuffer(input, visual.mimetype, { maxSeconds: config.maxStickerSeconds });
    await sock.sendMessage(jid, { sticker, isAnimated: sticker.includes(Buffer.from('ANIM')) }, { quoted: message });
    return;
  }

  if (command.name === 'soundsticker' || command.name === 'audiosticker' || command.name === 'ss') {
    let visual = current?.kind === 'image' || current?.kind === 'video' || current?.kind === 'sticker'
      ? current
      : quotedMedia;
    let audio = current?.kind === 'audio' ? current : null;

    if (!visual || visual.kind === 'audio') {
      await reply(sock, jid, `Kirim/reply foto atau video dengan ${config.prefix}soundsticker. Untuk audio custom, kirim audio dengan membalas foto/video.`, message);
      return;
    }

    if (command.args.toLowerCase() === 'custom' && !audio) {
      pending.set(senderKey, visual);
      await reply(sock,jid,`Kirim audio/voice note berikutnya dalam 2 menit. ${config.prefix}cancel untuk batal.`,message);
      return;
    }
    const visualBuffer = await downloadMedia(visual);
    // Normalize visual ourselves, avoiding unbounded conversion in the transport library.
    const sticker = await toStickerBuffer(visualBuffer, visual.mimetype, {
      maxSeconds: config.maxStickerSeconds,
      maxBytes: MAX_WHATSAPP_STICKER_BYTES
    });
    let opusAudio;
    if (audio) {
      const audioBuffer = await downloadMedia(audio);
      opusAudio = await toOpusOgg(audioBuffer, audio.mimetype, { maxSeconds: config.maxAudioSeconds });
    } else if (visual.kind === 'video') {
      opusAudio = await extractAudioFromVideo(visualBuffer, visual.mimetype, { maxSeconds: config.maxAudioSeconds });
    }
    if (!opusAudio) {
      const audioBuffer = await readDefaultAudio(config.defaultAudio);
      opusAudio = await toOpusOgg(audioBuffer, 'audio/ogg; codecs=opus', { maxSeconds: config.maxAudioSeconds });
    }

    const seconds = await probeDurationSeconds(opusAudio, 'audio/ogg; codecs=opus');

    await sock.sendMessage(jid, {
      audioSticker: {
        sticker,
        audio: opusAudio,
        animated: sticker.includes(Buffer.from('ANIM')),
        ...(seconds ? { seconds } : {})
      }
    }, { quoted: message });
    return;
  }

  await reply(sock, jid, `Perintah tidak dikenal. Ketik ${config.prefix}help.`, message);
}

export async function startWhatsApp(status = {}) {
  const { state, saveCreds } = await useMultiFileAuthState(config.authDir);
  let socket;
  let reconnecting = false;
  let busy = false;

  const connect = async () => {
    status.connection = 'connecting';
    socket = makeWASocket({
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger)
      },
      browser: Browsers.ubuntu(config.botName),
      logger,
      printQRInTerminal: false,
      syncFullHistory: false,
      markOnlineOnConnect: false
    });

    socket.ev.on('creds.update', saveCreds);
    socket.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
      if (qr) {
        status.qr = true;
        status.connection = 'connecting';
        logger.info('QR tersedia. Buka WhatsApp → Perangkat tertaut → Tautkan perangkat.');
        qrcode.generate(qr, { small: true });
      }
      if (connection === 'open') {
        status.connection = 'open';
        status.qr = false;
        status.lastError = null;
        logger.info('WhatsApp terhubung.');
      }
      if (connection === 'close') {
        status.connection = 'closed';
        status.qr = false;
        const code = lastDisconnect?.error?.output?.statusCode;
        status.lastError = lastDisconnect?.error?.message || `disconnect code ${code ?? 'unknown'}`;
        if (code !== DisconnectReason.loggedOut && !reconnecting) {
          reconnecting = true;
          setTimeout(async () => {
            reconnecting = false;
            try { await connect(); } catch (error) {
              status.lastError = error.message;
              logger.error({err:error},'Reconnect gagal; restart bot untuk mencoba ulang.');
            }
          }, 5000);
        } else if (code === DisconnectReason.loggedOut) {
          logger.error('Sesi logout. Hapus folder auth/ jika ingin menautkan ulang.');
        }
      }
    });

    socket.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify' || busy) return;
      busy = true;
      try {
      for (const message of messages) {
        if (!message.message || message.key.fromMe) continue;
        try {
          await handleCommand(socket, message);
        } catch (error) {
          logger.error({ err: error }, 'Gagal memproses perintah');
          if (message.key.remoteJid) {
            await reply(socket, message.key.remoteJid, `Gagal memproses media: ${error.message}`, message).catch(() => {});
          }
        }
      }
      } finally { busy = false; }
    });

    return socket;
  };

  await connect();
  return socket;
}

export async function checkAuthDirectory() {
  await fs.mkdir(config.authDir, { recursive: true });
}
