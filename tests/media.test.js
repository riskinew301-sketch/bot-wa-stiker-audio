import test from 'node:test';
import assert from 'node:assert/strict';
import { isOpusOgg, isWebp, mediaExtension, isAnimatedMedia } from '../src/media.js';

test('recognizes WebP and Ogg/Opus signatures', () => {
  assert.equal(isWebp(Buffer.from('RIFFxxxxWEBP')), true);
  assert.equal(isOpusOgg(Buffer.concat([Buffer.from('OggS'), Buffer.alloc(70), Buffer.from('OpusHead')])), true);
  assert.equal(isWebp(Buffer.from('not-webp')), false);
});

test('maps media types to safe temporary extensions', () => {
  assert.equal(mediaExtension('image/jpeg'), '.jpg');
  assert.equal(mediaExtension('video/mp4'), '.mp4');
  assert.equal(mediaExtension('audio/ogg; codecs=opus'), '.ogg');
});

test('detects animated source media', () => {
  assert.equal(isAnimatedMedia('video/mp4'), true);
  assert.equal(isAnimatedMedia('image/gif'), true);
  assert.equal(isAnimatedMedia('image/png'), false);
});
