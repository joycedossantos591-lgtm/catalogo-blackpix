export const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });

export function uuid() {
  return crypto.randomUUID();
}

export function isUuid(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function publicOrder(row) {
  return {
    orderId: row.id,
    amountCents: row.amount_cents,
    status: row.status,
    ...(row.status === "pending" && row.pix_code ? { pixCopyPasteCode: row.pix_code } : {}),
    ...(row.expires_at ? { expiresAt: row.expires_at } : {})
  };
}

export async function parseJson(request, maxBytes = 8192) {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > maxBytes) throw new Error("body_too_large");
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > maxBytes) throw new Error("body_too_large");
  try { return JSON.parse(raw); } catch { throw new Error("invalid_json"); }
}

export function providerHeaders(apiKey, requestId) {
  return {
    authorization: `Bearer ${apiKey}`,
    "content-type": "application/json",
    ...(requestId ? { "idempotency-key": requestId } : {})
  };
}

export async function providerFetch(url, init) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try { return await fetch(url, { ...init, signal: controller.signal }); }
  finally { clearTimeout(timeout); }
}

export async function reserveProviderSlot(db) {
  const minute = Math.floor(Date.now() / 60000);
  await db.prepare("DELETE FROM blackpix_usage WHERE minute_window < ?").bind(minute - 2).run();
  const row = await db.prepare(`INSERT INTO blackpix_usage (minute_window, calls) VALUES (?, 1)
    ON CONFLICT(minute_window) DO UPDATE SET calls = calls + 1 WHERE calls < 110
    RETURNING calls`).bind(minute).first();
  return Boolean(row);
}
