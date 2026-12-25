# Cloudflare Pages + BlackPix (Pix)

The catalog remains static HTML. `functions/api/` adds same-origin server endpoints; the BlackPix key and webhook secret are read only from Cloudflare secrets. Orders are stored in D1 before the BlackPix create call, and each retry uses the saved provider idempotency key and the same request body.

## Configure Cloudflare

1. Create a Cloudflare Pages project using this folder as the project root and build output directory. Leave the build command empty. The `/functions` folder is at the project root and `_routes.json` limits Function execution to `/api/*`.
2. Create a D1 database. In Pages **Settings → Bindings**, add a D1 binding named `DB`, then redeploy.
3. Apply `migrations/0001_create_orders.sql` to that D1 database using the Cloudflare D1 console or Wrangler.
4. Add these **secrets** in the Pages project settings, for both production and preview as appropriate:
   - `BLACKPIX_API_KEY` (the `bpx_live_...` key)
   - `BLACKPIX_WEBHOOK_SECRET` (the webhook signing secret from BlackPix)
5. In the BlackPix panel, register `https://SEU-DOMINIO/api/blackpix-webhook` for the `deposit.paid` event.
6. Add a Cloudflare rate-limiting rule for `POST /api/orders` to limit automated charge creation per source IP. The BlackPix per-key limit is also handled with `Retry-After`; this app does not retry a 429 before that time.

The browser sends product IDs and quantities only. The server calculates cents from `functions/lib/prices.js`, persists the order and provider UUID, and then calls BlackPix. A D1 counter caps this integration at 110 provider calls per minute, leaving room below BlackPix's 120-call limit. The checkout polls the local order endpoint; it only displays the paid result after a signed webhook or a matching paid response from the BlackPix consultation endpoint.

Do not put either BlackPix secret in `index.html`, `catalogo-estudo.json`, or any `VITE_`/`PUBLIC_` browser variable. Do not log request headers or Pix copy-and-paste codes.

## Local price updates

If catalog prices change, regenerate `functions/lib/prices.js` from `catalogo-estudo.json` so the amount shown and amount charged stay aligned. The API still recalculates from this server-side map; it never accepts a browser-supplied amount.

## Endpoints

- `POST /api/orders`: `{ "clientRequestId": "<UUID v4>", "items": [{ "productId": "3-1", "quantity": 1 }] }`
- `GET /api/orders/<order UUID>`: reconciles status with BlackPix and returns the current order state.
- `POST /api/blackpix-webhook`: validates `X-BlackPix-Signature` against the raw request body before parsing JSON.

This integration covers Pix only. USDT is not enabled or exposed by this checkout.
