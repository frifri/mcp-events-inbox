# MCP Events Inbox

Test your MCP server's webhook sender locally. The inbox verifies [OpenAI MCP Events](https://developers.openai.com/plugins/build/mcp-events) signatures and prints each event it accepts. You don't need a public callback URL or an AI client.

The inbox runs on Node.js 22 or later without any npm packages.

## Send a price change webhook

The [example sender](examples/send-event.mjs) reports a price increase from `$29` to `$39`. It uses sample data and never visits the pricing page.

Open two terminals in the project directory. In the first, start the inbox.

```sh
node inbox.mjs
```

Leave it running. Copy the secret after `Temporary demo secret:`, including the `whsec_` prefix.

In the second terminal, run the sender.

```sh
node examples/send-event.mjs
```

Paste the secret and press Enter. The sender signs the event, posts it to `http://127.0.0.1:8787/events`, and prints the response.

```text
200 {"received":true}
```

The first terminal shows the event with the current timestamp.

```json
{
  "eventId": "evt_price_change",
  "name": "monitor.change_detected",
  "timestamp": "2026-01-15T12:00:00.000Z",
  "data": {
    "url": "https://example.com/pricing",
    "before": "$29",
    "after": "$39"
  },
  "cursor": null
}
```

`"cursor": null` means the sender can't replay events you missed.

Check `before` and `after` even if you get a `200`. The inbox checks that `data` is an object, but it can't tell if the sender swapped the prices.

To test a bad signature, restart the inbox and run the sender with the old secret. The sender gets `401` and the inbox prints `Invalid webhook-signature`.

For a demo in one terminal, run `node inbox.mjs --demo`. It verifies a signed challenge on a free local port, sends the price change, then exits.

## Test your own sender

With the inbox running, call your server's webhook delivery function directly in a local test.

| Input | Test value |
| --- | --- |
| Callback URL | The URL the inbox prints at startup |
| Signing secret | The current `whsec_` secret |
| Subscription ID | `sub_pricing` |
| Event | A sample event from your application |

Use test data. The inbox prints the full event on every successful delivery, including retries. It doesn't store events or block replays.

The inbox listens on port `8787` by default. Set `MCP_INBOX_PORT=0` for a free port or specify a port number. If you set `MCP_SECRET`, the inbox uses it without printing it.

The inbox doesn't run an MCP server or register subscriptions. Real subscriptions require a public HTTPS URL. Keep callback validation enabled in production.

## Troubleshoot a rejected request

The inbox prints the reason and returns it in the JSON `error` field.

Send a `POST` request to `/events` with `Content-Type: application/json` and `X-MCP-Subscription-Id`. The body must contain one JSON object and fit within 256 KiB.

### Signatures

Set `webhook-timestamp` to the current Unix time in seconds. The inbox rejects timestamps more than five minutes in the past or future.

Remove the `whsec_` prefix and decode the rest as base64 to get the signing key. Compute HMAC-SHA256 over `webhook-id.webhook-timestamp.rawBody`. Sign the exact bytes you send. Even one extra space changes the signature.

In `webhook-signature`, prefix the base64 signature with `v1,`. Separate multiple Standard Webhooks signatures with spaces.

### Request body

For verification, set `type` to `verification` and include a nonempty `challenge` string. The inbox echoes the challenge.

For events, omit `type`. The `eventId` must match `webhook-id`. Include a nonempty `name`, an ISO 8601 `timestamp` with a time zone, and a JSON object in `data`.

## Run the tests

```sh
node --test inbox.test.mjs
```

The tests use Web Crypto to sign requests independently of the inbox. They send the requests over HTTP on a free local port.
