import { createHmac } from 'node:crypto';
import { createInterface } from 'node:readline/promises';

const terminal = createInterface({ input: process.stdin, output: process.stdout });
const secret = await terminal.question('Paste the temporary inbox secret: ');
terminal.close();

const event = {
  eventId: 'evt_price_change',
  name: 'monitor.change_detected',
  timestamp: new Date().toISOString(),
  data: { url: 'https://example.com/pricing', before: '$29', after: '$39' },
  cursor: null,
};

// Sign the same JSON string that fetch sends.
const body = JSON.stringify(event);
const timestamp = Math.floor(Date.now() / 1000);
const key = Buffer.from(secret.trim().slice('whsec_'.length), 'base64');
const signature = createHmac('sha256', key)
  .update(`${event.eventId}.${timestamp}.${body}`)
  .digest('base64');

const response = await fetch('http://127.0.0.1:8787/events', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-MCP-Subscription-Id': 'sub_pricing',
    'webhook-id': event.eventId,
    'webhook-timestamp': String(timestamp),
    'webhook-signature': `v1,${signature}`,
  },
  body,
});

console.log(response.status, await response.text());
if (!response.ok) process.exitCode = 1;
