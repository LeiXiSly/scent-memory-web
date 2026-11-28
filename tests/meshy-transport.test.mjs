import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assetTransport } from '../scripts/meshy-transport.mjs';

test('API posts use the proxy once and never fall back or replay', async () => {
  let calls = 0;
  const transport = assetTransport(async () => { calls++; throw new Error('offline'); }, async () => { assert.fail('must not replay'); });
  await assert.rejects(transport('https://api.meshy.ai/openapi/v2/text-to-3d', { method: 'POST' }));
  assert.equal(calls, 1);
});

test('asset reads prefer direct and can fall back to proxy', async () => {
  const calls = [];
  const transport = assetTransport(async () => { calls.push('proxy'); return new Response('glTF'); }, async () => { calls.push('direct'); throw new Error('offline'); });
  assert.equal(await (await transport('https://assets.meshy.ai/model.glb')).text(), 'glTF');
  assert.deepEqual(calls, ['direct', 'proxy']);
});

test('aborted downloads do not start a second request', async () => {
  const abort = new AbortController();
  const transport = assetTransport(async () => assert.fail('aborted'), async () => { abort.abort(); throw new Error('aborted'); });
  await assert.rejects(transport('https://assets.meshy.ai/model.glb', { signal: abort.signal }));
});
