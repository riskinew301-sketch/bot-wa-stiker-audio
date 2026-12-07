import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand, getHelpText } from '../src/commands.js';

test('parses a command from a caption', () => {
  assert.deepEqual(parseCommand('!soundsticker now', '!'), {
    name: 'soundsticker',
    args: 'now'
  });
});

test('accepts slash commands while the configured prefix is dot', () => {
  assert.deepEqual(parseCommand('/sticker', '.'), {
    name: 'sticker',
    args: ''
  });
});

test('ignores ordinary text', () => {
  assert.equal(parseCommand('hello bot', '!'), null);
});

test('help documents both sticker workflows', () => {
  const help = getHelpText('!');
  assert.match(help, /sticker/i);
  assert.match(help, /soundsticker/i);
});
