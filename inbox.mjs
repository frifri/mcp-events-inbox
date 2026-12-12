import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';

const demo = process.argv.includes('--demo');
const secret = process.env.MCP_SECRET ?? `whsec_${randomBytes(32).toString('base64')}`;
const key = Buffer.from(secret.slice(6), 'base64');
if (key.length < 24 || key.length > 64 || secret !== `whsec_${key.toString('base64')}`) {
  console.error('Expected MCP_SECRET = whsec_ followed by 24-64 bytes encoded as base64');
  process.exit(1);
}

function sign(id, timestamp, body) {
  return createHmac('sha256', key).update(`${id}.${timestamp}.`).update(body).digest();
}

function verify(headers, body) {
  const id = headers['webhook-id'];
  const timestamp = headers['webhook-timestamp'];
  if (!id || !/^\d+$/.test(timestamp) || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) {
    return 'Missing webhook-id or invalid webhook-timestamp (expected Unix seconds within 5 minutes)';
  }
  const expected = sign(id, timestamp, body);
  const valid = (headers['webhook-signature'] ?? '').split(' ').some(entry => {
    if (!entry.startsWith('v1,')) return false;
    const signature = Buffer.from(entry.slice(3), 'base64');
    return signature.length === expected.length && signature.toString('base64') === entry.slice(3)
      && timingSafeEqual(signature, expected);
  });
  return valid ? null : 'Invalid webhook-signature: check the secret and exact body bytes';
}

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = value => typeof value === 'string' && value.trim().length > 0;

const server = createServer(async (request, response) => {
  function reply(status, result) {
    if (status >= 400) console.error(`${status} ${result.error}`);
    response.writeHead(status, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(result));
  }

  if (request.url !== '/events') return reply(404, { error: 'Use /events' });
  if (request.method !== 'POST') return reply(405, { error: 'Use POST' });
  const headers = request.headers;
  if (!/^application\/json(?:;|$)/i.test(headers['content-type'])) {
    return reply(415, { error: 'Expected application/json' });
  }
  if (!headers['x-mcp-subscription-id']) return reply(400, { error: 'Missing X-MCP-Subscription-Id' });

  const chunks = [];
  let size = 0;
  let event;
  try {
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > 262144) {
        request.resume();
        return reply(413, { error: 'Body exceeds 256 KiB' });
      }
      chunks.push(chunk);
    }
    const body = Buffer.concat(chunks);
    const error = verify(headers, body);
    if (error) return reply(401, { error });
    event = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
  } catch {
    return reply(400, { error: 'Expected a complete UTF-8 JSON body' });
  }

  if (!isObject(event)) return reply(400, { error: 'Expected one JSON object' });
  if (event.type === 'verification' && isText(event.challenge)) {
    console.log('Verified callback challenge');
    return reply(200, { challenge: event.challenge });
  }
  if ('type' in event) return reply(400, { error: 'Unsupported or malformed control message' });
  if (event.eventId !== headers['webhook-id']) return reply(400, { error: 'eventId must match webhook-id' });
  if (!isText(event.name) || !isObject(event.data)) return reply(400, { error: 'Expected name and data object' });
  if (!isText(event.timestamp) || !/T.*(Z|[+-]\d\d:\d\d)$/.test(event.timestamp) || !Number.isFinite(Date.parse(event.timestamp))) {
    return reply(400, { error: 'Expected ISO timestamp with timezone' });
  }
  console.log(JSON.stringify(event, null, 2));
  reply(200, { received: true });
});

async function send(url, id, message) {
  const body = JSON.stringify(message);
  const timestamp = Math.floor(Date.now() / 1000);
  const response = await fetch(url, {
    method: 'POST', body,
    headers: {
      'Content-Type': 'application/json',
      'X-MCP-Subscription-Id': 'sub_demo',
      'webhook-id': id,
      'webhook-timestamp': String(timestamp),
      'webhook-signature': `v1,${sign(id, timestamp, body).toString('base64')}`,
    },
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

server.on('error', error => {
  console.error(error.message);
  process.exitCode = 1;
});
const port = demo ? 0 : Number(process.env.MCP_INBOX_PORT ?? 8787);
server.listen(port, '127.0.0.1', async () => {
  const url = `http://127.0.0.1:${server.address().port}/events`;
  if (!demo) {
    console.log(`Listening at ${url}`);
    if (process.env.MCP_SECRET === undefined) console.log(`Temporary demo secret: ${secret}`);
    return;
  }
  try {
    const challenge = randomBytes(24).toString('hex');
    const result = await send(url, 'msg_demo', { type: 'verification', challenge });
    if (result.challenge !== challenge) throw new Error('Challenge mismatch');
    await send(url, 'evt_demo', {
      eventId: 'evt_demo', name: 'monitor.change_detected', timestamp: new Date().toISOString(),
      data: { url: 'https://example.com/pricing', before: '$29', after: '$39' }, cursor: null,
    });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    server.close();
  }
});
