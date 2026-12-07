import test from 'node:test';
import assert from 'node:assert/strict';
import { collectLimited } from '../src/limits.js';
test('collects a stream without exceeding its byte cap', async()=>{
  async function* data(){yield Buffer.alloc(3); yield Buffer.alloc(3);}
  await assert.rejects(collectLimited(data(),5),/besar|batas/i);
  assert.equal((await collectLimited(data(),6)).length,6);
});
