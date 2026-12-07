import test from 'node:test';
import assert from 'node:assert/strict';
import { PendingAudio } from '../src/pending.js';
test('visual is scoped to chat and sender, consumed once', () => {
  const pending = new PendingAudio();
  pending.set('group:userA', {node:'visual'});
  assert.equal(pending.take('group:userB'), null);
  assert.deepEqual(pending.take('group:userA'), {node:'visual'});
  assert.equal(pending.take('group:userA'), null);
});
test('expired visual is discarded and cancel removes pending selection', () => {
  let now=0;
  const pending = new PendingAudio({ttl:100, now:()=>now});
  pending.set('a',{}); now=101;
  assert.equal(pending.take('a'),null);
  pending.set('a',{}); pending.cancel('a');
  assert.equal(pending.take('a'),null);
});
