import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { OPTIONS, POST } from '../app/api/meshy/route.ts';
import { handleMeshy } from '../lib/meshy-handler.ts';

const originalFetch = globalThis.fetch;
const originalKey = process.env.MESHY_API_KEY;
const originalPagesOrigin = process.env.MESHY_PAGES_ORIGIN;
beforeEach(() => { process.env.MESHY_API_KEY = 'test-only-placeholder'; });
afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalKey === undefined) delete process.env.MESHY_API_KEY;
  else process.env.MESHY_API_KEY = originalKey;
  if (originalPagesOrigin === undefined) delete process.env.MESHY_PAGES_ORIGIN;
  else process.env.MESHY_PAGES_ORIGIN = originalPagesOrigin;
});

const memory = {
  season: 'Autumn',
  place: 'my grandparents’ garden',
  scent: 'wet soil, cedarwood and bruised pear leaves',
  details: 'A narrow stone path and low evening light.',
};
const request = (body, headers = {}) => new Request('https://example.com/api/meshy', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
});

test('rejects a missing server credential without contacting the provider', async () => {
  delete process.env.MESHY_API_KEY;
  globalThis.fetch = () => { throw new Error('must not fetch'); };
  assert.equal((await POST(request({ action: 'create', ...memory }))).status, 503);
});

test('uses the server credential and never requires a browser credential', async () => {
  globalThis.fetch = async (_, options) => {
    assert.equal(options.headers.Authorization, 'Bearer test-only-placeholder');
    assert.equal(new Headers(request({ action: 'create', ...memory }).headers).has('x-meshy-key'), false);
    return Response.json({ result: 'preview-task' });
  };
  assert.equal((await (await POST(request({ action: 'create', ...memory }))).json()).id, 'preview-task');
});

test('does not expose a browser-facing credential verification action', async () => {
  globalThis.fetch = () => { throw new Error('must not fetch'); };
  assert.equal((await POST(request({ action: 'verify' }))).status, 400);
});

test('submits open scent text directly to preview, never to an image endpoint', async () => {
  globalThis.fetch = async (url, options) => {
    const payload = JSON.parse(options.body);
    assert.equal(String(url), 'https://api.meshy.ai/openapi/v2/text-to-3d');
    assert.equal(options.method, 'POST');
    assert.equal(payload.mode, 'preview');
    assert.ok(payload.prompt.includes(memory.place));
    assert.ok(payload.prompt.includes(memory.scent));
    assert.ok(payload.prompt.includes('distinct object or material regions'));
    assert.equal('image_url' in payload, false);
    return Response.json({ result: 'preview-task' });
  };
  assert.deepEqual(await (await POST(request({ action: 'create', ...memory }))).json(), { id: 'preview-task' });
});

test('validates user-written fields before a billable request', async () => {
  globalThis.fetch = () => { throw new Error('must not fetch'); };
  for (const changes of [
    { place: ' ' },
    { place: 'a'.repeat(121) },
    { season: 'Harvest' },
    { details: 'a'.repeat(501) },
    { scent: ' ' },
    { scent: 'a'.repeat(161) },
  ]) assert.equal((await POST(request({ action: 'create', ...memory, ...changes }))).status, 400);
});

test('refine preserves material regions for browser-side point-cloud colouring', async () => {
  globalThis.fetch = async (_, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.mode, 'refine');
    assert.equal(body.preview_task_id, 'preview-task');
    assert.equal(body.enable_pbr, true);
    return Response.json({ result: 'refine-task' });
  };
  assert.equal((await (await POST(request({ action: 'refine', taskId: 'preview-task' }))).json()).id, 'refine-task');
});

test('normalizes authentication and payment errors without reflecting secrets', async () => {
  for (const status of [401, 402, 429]) {
    globalThis.fetch = async () => new Response('private upstream information', { status });
    const response = await POST(request({ action: 'status', taskId: 'test-task' }));
    assert.equal(response.status, status);
    assert.ok(!(await response.text()).includes('private upstream'));
  }
});

test('polling exposes only task status and clamped progress', async () => {
  globalThis.fetch = async () => Response.json({ status: 'IN_PROGRESS', progress: 150, model_urls: { glb: 'private signed URL' } });
  assert.deepEqual(await (await POST(request({ action: 'status', taskId: 'test-task' }))).json(), { status: 'IN_PROGRESS', progress: 100 });
});

test('polling retries transient upstream connection failures', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (calls < 3) throw new Error('temporary connection loss');
    return Response.json({ status: 'IN_PROGRESS', progress: 24 });
  };
  const response = await POST(request({ action: 'status', taskId: 'test-task' }));
  assert.equal(response.status, 200);
  assert.equal(calls, 3);
  assert.deepEqual(await response.json(), { status: 'IN_PROGRESS', progress: 24 });
});

test('model proxy rejects unexpected download hosts', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ status: 'SUCCEEDED', model_urls: { glb: 'https://127.0.0.1/private' } }); };
  assert.equal((await POST(request({ action: 'model', taskId: 'test-task' }))).status, 502);
  assert.equal(calls, 1);
});

test('model proxy streams a completed GLB from Meshy', async () => {
  let calls = 0;
  globalThis.fetch = async () => ++calls === 1 ? Response.json({ status: 'SUCCEEDED', model_urls: { glb: 'https://assets.meshy.ai/test.glb' } }) : new Response(new Uint8Array([103, 108, 84, 70]));
  const response = await POST(request({ action: 'model', taskId: 'test-task' }));
  assert.equal(response.headers.get('content-type'), 'model/gltf-binary');
  assert.equal(await response.text(), 'glTF');
});

test('uncertain POST failure does not retry', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error('timeout'); };
  const response = await POST(request({ action: 'create', ...memory }));
  assert.equal(calls, 1);
  assert.ok((await response.json()).error.includes('before submitting another generation'));
});

test('rejects a cross-origin request', async () => {
  assert.equal((await POST(request({ action: 'create', ...memory }, { origin: 'https://other.example' }))).status, 403);
});

test('permits the configured Pages origin and no other preflight origin', async () => {
  const allowed = 'https://example.github.io';
  process.env.MESHY_PAGES_ORIGIN = allowed;
  const preflight = (origin) => OPTIONS(new Request('https://example.com/api/meshy', {
    method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST' },
  }));
  assert.equal(preflight(allowed).status, 204);
  assert.equal(preflight(allowed).headers.get('access-control-allow-origin'), allowed);
  assert.equal(preflight('https://other.example').status, 403);
  globalThis.fetch = async () => Response.json({ result: 'pages-task' });
  const response = await POST(request({ action: 'create', ...memory }, { origin: allowed }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), allowed);
  assert.equal((await response.json()).id, 'pages-task');
});

test('local transport handles task creation and model downloads without falling back to direct fetch', async () => {
  globalThis.fetch = () => { throw new Error('direct connection must not be used'); };
  const calls = [];
  const transport = async (url, options) => {
    calls.push(String(url));
    if (options.method === 'POST') {
      assert.equal(options.headers.Authorization, 'Bearer local-test-key');
      return Response.json({ result: 'local-task' });
    }
    if (String(url).endsWith('/local-task')) {
      assert.equal(options.headers.Authorization, 'Bearer local-test-key');
      return Response.json({ status: 'SUCCEEDED', model_urls: { glb: 'https://assets.meshy.ai/local.glb' } });
    }
    assert.equal(options.headers, undefined, 'do not send API credentials to model assets');
    return new Response('glTF');
  };
  const created = await handleMeshy(request({ action: 'create', ...memory }), transport, 'local-test-key');
  assert.deepEqual(await created.json(), { id: 'local-task' });
  const model = await handleMeshy(request({ action: 'model', taskId: 'local-task' }), transport, 'local-test-key');
  assert.equal(await model.text(), 'glTF');
  assert.equal(calls.length, 3);
});
