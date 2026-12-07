import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { extractAudioFromVideo, isOpusOgg, toStickerBuffer, toOpusOgg } from '../src/media.js';
import { config } from '../src/config.js';

test('animated WebP contains a correct seekable RIFF length', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sticker-test-'));
  try {
    const input = path.join(dir, 'test.mp4');
    execFileSync('ffmpeg', ['-v','error','-y','-f','lavfi','-i','testsrc2=size=128x128:rate=5:duration=1','-c:v','mpeg4',input]);
    const result = await toStickerBuffer(await fs.readFile(input), 'video/mp4');
    assert.equal(result.readUInt32LE(4), result.length - 8, 'RIFF length must match file size');
    assert.ok(result.includes(Buffer.from('ANIM')));
    const audioStickerVisual = await toStickerBuffer(await fs.readFile(input), 'video/mp4', {
      maxSeconds: 15,
      maxBytes: 500 * 1024
    });
    assert.ok(audioStickerVisual.length <= 500 * 1024, 'audio-sticker visual must fit within 500 KiB');
  } finally { await fs.rm(dir, {recursive:true, force:true}); }
});

test('existing WebP at the configured size limit is accepted', async () => {
  const input = Buffer.alloc(config.maxStickerBytes);
  input.write('RIFF'); input.writeUInt32LE(input.length - 8, 4); input.write('WEBP', 8);
  assert.equal((await toStickerBuffer(input, 'image/webp')).length, config.maxStickerBytes);
});

test('oversized existing WebP is rejected instead of bypassing limits', async () => {
  const input = Buffer.alloc(config.maxStickerBytes + 1);
  input.write('RIFF'); input.writeUInt32LE(input.length - 8, 4); input.write('WEBP', 8);
  await assert.rejects(toStickerBuffer(input,'image/webp'), /besar|limit|batas/i);
});

test('existing Opus is trimmed to the configured maximum duration', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'audio-test-'));
  try {
    const input = path.join(dir,'input.ogg');
    const output = path.join(dir,'output.ogg');
    execFileSync('ffmpeg',['-v','error','-y','-f','lavfi','-i','sine=duration=3','-c:a','libopus',input]);
    await fs.writeFile(output, await toOpusOgg(await fs.readFile(input),'audio/ogg', {maxSeconds:1}));
    const seconds = Number(execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',output]).toString().trim());
    assert.ok(seconds <= 1.1, `duration=${seconds}`);
  } finally { await fs.rm(dir, {recursive:true,force:true}); }
});

test('extracts and normalizes the first audio track from a video', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'video-audio-test-'));
  try {
    const input = path.join(dir, 'input.mp4');
    execFileSync('ffmpeg', [
      '-v', 'error', '-y',
      '-f', 'lavfi', '-i', 'color=c=black:s=160x160:r=10:d=2',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
      '-shortest', '-c:v', 'mpeg4', '-c:a', 'aac', input
    ]);
    const audio = await extractAudioFromVideo(await fs.readFile(input), 'video/mp4', { maxSeconds: 1 });
    assert.equal(isOpusOgg(audio), true);
    const output = path.join(dir, 'output.ogg');
    await fs.writeFile(output, audio);
    const duration = Number(execFileSync('ffprobe', [
      '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', output
    ]).toString().trim());
    assert.ok(duration <= 1.1, `duration=${duration}`);
  } finally { await fs.rm(dir, {recursive:true, force:true}); }
});

test('returns null when a video has no audio track', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'silent-video-test-'));
  try {
    const input = path.join(dir, 'silent.mp4');
    execFileSync('ffmpeg', [
      '-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=160x160:r=10:d=1',
      '-an', '-c:v', 'mpeg4', input
    ]);
    const audio = await extractAudioFromVideo(await fs.readFile(input), 'video/mp4');
    assert.equal(audio, null);
  } finally { await fs.rm(dir, {recursive:true, force:true}); }
});
