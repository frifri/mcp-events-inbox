import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, webcrypto } from 'node:crypto';
import { once } from 'node:events';
import { after, before, test } from 'node:test';

const bytes = randomBytes(32);
const key = await webcrypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
const event = JSON.stringify({ eventId: 'evt_1', name: 'issue.created', timestamp: new Date().toISOString(), data: {} });
let inbox;
let url;

before(async () => {
  inbox = spawn(process.execPath, ['inbox.mjs'], {
    cwd: new URL('.', import.meta.url),
    env: { ...process.env, MCP_INBOX_PORT: '0', MCP_SECRET: `whsec_${bytes.toString('base64')}` },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const [output] = await once(inbox.stdout, 'data', { signal: AbortSignal.timeout(5000) });
  url = output.toString().trim().replace(/^Listening at /, '');
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/events$/);
  inbox.stdout.resume();
});

after(() => inbox.kill());

async function deliver(body, { age = 0, headers = {}, suffix = '' } = {}) {
  const timestamp = Math.floor(Date.now() / 1000) - age;
  const input = new TextEncoder().encode(`evt_1.${timestamp}.${body}`);
  const digest = await webcrypto.subtle.sign('HMAC', key, input);
  return fetch(url, {
    method: 'POST', body: body + suffix,
    headers: {
      'Content-Type': 'application/json',
      'X-MCP-Subscription-Id': 'sub_test',
      'webhook-id': 'evt_1',
      'webhook-timestamp': String(timestamp),
      'webhook-signature': `v1,old v1,${Buffer.from(digest).toString('base64')}`,
      ...headers,
    },
  });
}

test('echoes a signed challenge', async () => {
  const response = await deliver(JSON.stringify({ type: 'verification', challenge: 'hello' }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { challenge: 'hello' });
});

for (const [name, body, options, status, diagnostic] of [
  ['accepts a rotated signature', event, {}, 200],
  ['rejects changed bytes', event, { suffix: ' ' }, 401, /signature/],
  ['rejects stale deliveries', event, { age: 600 }, 401, /timestamp/],
  ['rejects mismatched IDs', event.replace('evt_1', 'other'), {}, 400, /eventId/],
  ['rejects invalid JSON', '{', {}, 400, /JSON/],
  ['rejects unsigned requests', event, { headers: { 'webhook-signature': '' } }, 401, /signature/],
  ['requires a subscription ID', event, { headers: { 'X-MCP-Subscription-Id': '' } }, 400, /Subscription/],
  ['accepts exactly 256 KiB', event.padEnd(262144), {}, 200],
  ['rejects oversized requests', event.padEnd(262145), {}, 413, /256 KiB/],
]) {
  test(name, async () => {
    const response = await deliver(body, options);
    const result = await response.json();
    assert.equal(response.status, status);
    if (diagnostic) assert.match(result.error, diagnostic);
    else assert.equal(result.received, true);
  });
}
