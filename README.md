# MCP Events Inbox

Test your MCP server's webhook sender locally without a public callback URL or an AI client. The inbox checks [OpenAI MCP Events](https://developers.openai.com/plugins/build/mcp-events) webhook signatures and prints accepted events. `inbox.mjs` runs on Node.js 22 or later without any npm packages.

## Send a price change webhook

Suppose your MCP server monitors a pricing page. When the price goes from `$29` to `$39`, it sends a `monitor.change_detected` webhook. You want to check that the signature is valid and that the event includes both prices.

Open two terminals in the project directory. The [example sender](examples/send-event.mjs) uses sample prices and never visits the page. This example uses the default port, `8787`, and a temporary secret.

### 1. Start the inbox in terminal 1

```sh
node inbox.mjs
```

Leave it running. Copy the whole secret after `Temporary demo secret:`, including the `whsec_` prefix.

### 2. Send the webhook from terminal 2

```sh
node examples/send-event.mjs
```

Paste the secret at the prompt and press Enter. The sender signs the event and posts it to `http://127.0.0.1:8787/events`. Terminal 2 shows the inbox's response.

```text
200 {"received":true}
```

### 3. Check the event in terminal 1

```json
{
  "eventId": "evt_price_change",
  "name": "monitor.change_detected",
  "timestamp": "2026-01-15T12:00:00.000Z",
  "data": {
    "url": "https://example.com/pricing",
    "before": "$29",
    "after": "$39"
  }
}
```

Your timestamp will differ. Check that `before` and `after` match the prices you expected. The inbox checks that `data` is an object, but it doesn't validate the fields inside it.

To see a failed delivery, restart the inbox and run the sender again with the old secret. The sender gets `401` and the inbox prints `Invalid webhook-signature` instead of the event.

## Use your own sender

Leave the inbox running. In a local test, call your server's webhook delivery function with the same inputs as the example sender.

| Input | Test value |
| --- | --- |
| Callback URL | `http://127.0.0.1:8787/events` or the URL the inbox printed |
| Signing secret | The current `whsec_` secret from terminal 1 |
| Subscription ID | `sub_pricing` |
| Event | A sample event from your application |

Use test data because the inbox prints the full event. It doesn't store events or block replays, so each successful retry prints again.

Set `MCP_INBOX_PORT` to change the inbox port or use `0` for a free port. If you set `MCP_SECRET`, the inbox uses that secret without printing it.

The inbox doesn't run an MCP server or register subscriptions. Real subscriptions require public HTTPS. Keep production callback validation enabled.

## Troubleshoot a rejected request

For rejected requests, the inbox returns a JSON `error` and prints the reason in the terminal.

POST one JSON object of at most 256 KiB to `/events`. Include `Content-Type: application/json` and `X-MCP-Subscription-Id`.

### Signatures

Use Unix seconds for `webhook-timestamp`. The signing time must be within five minutes of the receiver's clock.

Remove the `whsec_` prefix and base64-decode the rest to get the signing key. Compute HMAC-SHA256 over `webhook-id.webhook-timestamp.rawBody`. Sign the exact bytes you send. Even one extra space changes the signature.

In `webhook-signature`, prefix the base64 signature with `v1,`. Separate multiple Standard Webhooks signatures with spaces.

### Request body

For verification, set `type` to `verification` and include a nonempty `challenge` string. The inbox echoes the challenge.

For events, omit `type`. Match `eventId` to `webhook-id`. Include a nonempty `name`, an ISO `timestamp` with a time zone, and a JSON object in `data`.

## Run the tests

Run `node inbox.mjs --demo` for a one-terminal demo. It verifies a signed challenge on a free local port, sends the price change, then exits.

```sh
node --test inbox.test.mjs
```

The tests sign requests independently with Web Crypto and send them over HTTP to a free local port.
