# MCP Events Inbox

Debug the webhook sender in your MCP server without deploying a callback or connecting an AI client. One file, Node.js 22+, no npm install.

## Try it

```sh
node inbox.mjs --demo
```

The demo starts a loopback listener on a free port, verifies a signed challenge round trip, delivers a fictional `monitor.change_detected` event, then exits. It never fetches the example page.

Run `node --test inbox.test.mjs` to exercise the receiver over HTTP. The tests use an independent Web Crypto signer and a temporary local port.

## Test your sender

```sh
node inbox.mjs
```

Set `MCP_INBOX_PORT` to change the default port (8787). Use `0` for a free port and check the printed URL.

1. Copy the temporary `whsec_` secret printed at startup, or set `MCP_SECRET` to a test secret before launching. Supplied secrets are not printed.
2. In a local test harness, call your webhook delivery function directly with `http://127.0.0.1:8787/events`, that secret, and a test subscription ID. Use synthetic data: accepted events appear in the terminal.
3. Check the HTTP response. A signed verification request returns the challenge. An accepted event returns `200`. Failures include an `error` message in the response and terminal.

Keep production callback validation enabled. A real subscription must use public HTTPS, so this local HTTP endpoint is for testing the delivery function in isolation.

## What it checks

- One JSON POST of at most 256 KiB, with `X-MCP-Subscription-Id` present.
- Standard Webhooks `v1` HMAC-SHA256 over `webhook-id.webhook-timestamp.rawBody`, using the decoded key. The signing time must be within five minutes. Multiple space-separated signatures are supported.
- A verification challenge, or an event with matching `eventId` and `webhook-id`, a name, a timestamp with timezone, and an object in `data`.

If a signature fails, check that you signed the exact bytes you sent, not a re-serialized JSON object. Use Unix seconds for the signing timestamp, not milliseconds.

This is a development receiver for the [OpenAI MCP Events webhook profile](https://developers.openai.com/plugins/build/mcp-events), not an MCP server or conformance suite. It does not register subscriptions, validate application schemas, prevent replays, or persist events. Retries print again by design.
