# MCP Events Inbox

Test your MCP server's webhook sender locally without a public callback URL or an AI client. The inbox checks [OpenAI MCP Events](https://developers.openai.com/plugins/build/mcp-events) webhook signatures and prints accepted events. `inbox.mjs` runs on Node.js 22 or later without any npm packages.

## Run the demo

```sh
node inbox.mjs --demo
```

The demo sends itself a signed verification request on a free local port. It prints `Verified callback challenge` and a sample `monitor.change_detected` event, then exits. It never visits the URL in the event.

## Test your sender

```sh
node inbox.mjs
```

The inbox prints `http://127.0.0.1:8787/events` and a temporary `whsec_` secret by default.

- `MCP_INBOX_PORT` sets the port. Use `0` for a free port.
- `MCP_SECRET` supplies your own test secret. The inbox won't print it.

Call your webhook delivery function directly with the printed URL, the secret, and a test subscription ID. Use fake data because the terminal shows the full event.

The inbox echoes a valid verification challenge and returns HTTP `200` with `{"received":true}` for accepted events. If it rejects a request, it returns a JSON `error` and prints the reason.

The inbox doesn't store events or block replays. Each successful retry prints the event again.

The inbox doesn't run an MCP server or register subscriptions. Real subscriptions require public HTTPS. Keep production callback validation enabled.

## Troubleshoot a rejected request

POST one JSON object of at most 256 KiB to `/events`. Include `Content-Type: application/json` and `X-MCP-Subscription-Id`.

### Signatures

Use Unix seconds for `webhook-timestamp`. The signing time must be within five minutes of the receiver's clock.

Remove the `whsec_` prefix and base64-decode the rest to get the signing key. Compute HMAC-SHA256 over `webhook-id.webhook-timestamp.rawBody`. Sign the exact bytes you send. Even one extra space changes the signature.

In `webhook-signature`, prefix the base64 signature with `v1,`. Separate multiple Standard Webhooks signatures with spaces.

### Request body

For verification, set `type` to `verification` and include a nonempty `challenge` string.

For events, omit `type`. Match `eventId` to `webhook-id`. Include a nonempty `name`, an ISO `timestamp` with a time zone, and a JSON object in `data`.

The inbox checks these fields only. It doesn't validate your application's schema or test full MCP compliance.

## Run the tests

```sh
node --test inbox.test.mjs
```

The tests sign requests independently with Web Crypto and send them over HTTP to a free local port.
