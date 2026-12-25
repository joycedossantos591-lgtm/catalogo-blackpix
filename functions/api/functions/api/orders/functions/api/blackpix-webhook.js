import { json } from "../lib/http.js";

function constantTimeHexEqual(actual, expected) {
  if (!/^[0-9a-f]{64}$/i.test(actual) || !/^[0-9a-f]{64}$/i.test(expected)) return false;
  actual = actual.toLowerCase();
  expected = expected.toLowerCase();
  let difference = 0;
  for (let i = 0; i < 64; i++) difference |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return difference === 0;
}

async function sign(secret, timestamp, rawBody) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const prefix = new TextEncoder().encode(`${timestamp}.`);
  const signedBytes = new Uint8Array(prefix.length + rawBody.length);
  signedBytes.set(prefix);
  signedBytes.set(rawBody, prefix.length);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, signedBytes));
  return [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function onRequestPost({ request, env }) {
  if (!env.DB || !env.BLACKPIX_WEBHOOK_SECRET) return json({ error: "Webhook não configurado." }, 503);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") || "")) {
    return json({ error: "Content-Type deve ser application/json." }, 415);
  }
  const rawBody = new Uint8Array(await request.arrayBuffer());
  if (rawBody.length > 65536) return json({ error: "Evento muito grande." }, 413);
  const signature = request.headers.get("x-blackpix-signature") || "";
  const match = /^t=(\d+),v1=([0-9a-f]{64})$/i.exec(signature);
  if (!match) return json({ error: "Assinatura inválida." }, 401);
  const timestamp = Number(match[1]);
  if (!Number.isSafeInteger(timestamp) || Math.abs(Math.floor(Date.now() / 1000) - timestamp) > 300) {
    return json({ error: "Assinatura expirada." }, 401);
  }
  const expected = await sign(env.BLACKPIX_WEBHOOK_SECRET, match[1], rawBody);
  if (!constantTimeHexEqual(match[2], expected)) return json({ error: "Assinatura inválida." }, 401);

  let event;
  try { event = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(rawBody)); }
  catch { return json({ error: "JSON inválido." }, 400); }
  if (event?.type !== "deposit.paid") return json({ received: true });
  const deposit = event?.data?.deposit;
  if (typeof event.id !== "string" || !event.id || typeof deposit?.id !== "string" ||
      !Number.isSafeInteger(deposit.amountCents) || deposit.status !== "paid") return json({ error: "Evento inválido." }, 400);
  const order = await env.DB.prepare("SELECT id, amount_cents FROM orders WHERE deposit_id = ?").bind(deposit.id).first();
  if (!order || order.amount_cents !== deposit.amountCents) return json({ received: true });

  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO webhook_events (id, type, received_at) VALUES (?, ?, datetime('now'))")
      .bind(event.id, event.type),
    env.DB.prepare(`UPDATE orders SET status = 'paid', pix_code = NULL, paid_at = ?, updated_at = datetime('now')
      WHERE id = ? AND deposit_id = ? AND amount_cents = ?`)
      .bind(deposit.paidAt || event.createdAt || null, order.id, deposit.id, deposit.amountCents)
  ]);
  return json({ received: true });
}
