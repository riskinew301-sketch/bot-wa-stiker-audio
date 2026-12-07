const commandPattern = /^([!/.])([a-z0-9_-]+)(?:\s+([\s\S]*))?$/i;

export function parseCommand(text, configuredPrefix = '!') {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  const match = trimmed.match(commandPattern);
  if (!match) return null;

  const marker = match[1];
  if (marker !== configuredPrefix && !['!', '/', '.'].includes(marker)) return null;

  return {
    name: match[2].toLowerCase(),
    args: (match[3] || '').trim()
  };
}

export function getHelpText(prefix = '!') {
  return [
    '*Flowia Style Bot*',
    '',
    `${prefix}sticker — ubah foto/video menjadi stiker`,
    `${prefix}soundsticker — stiker dan suara digabung dalam satu pesan; video memakai audionya jika tersedia`,
    `${prefix}soundsticker custom — pada foto/video atau reply-nya, lalu kirim audio/VN dalam 2 menit`,
    `${prefix}cancel — batalkan pemilihan audio`,
    `${prefix}help — tampilkan bantuan ini`,
    '',
    'Catatan: pemutaran audio-stiker bergantung pada dukungan aplikasi WhatsApp penerima.'
  ].join('\n');
}
