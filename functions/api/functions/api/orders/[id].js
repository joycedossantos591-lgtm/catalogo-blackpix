import { json, isUuid, providerFetch, providerHeaders, publicOrder, reserveProviderSlot } from "../../lib/http.js";

const API = "https://blackpix.site/api/integrations/v1";

export async function onRequestGet({ params, env }) {
  if (!env.DB) return json({ error: "Banco D1 não configurado." }, 503);
  const id = params.id;
  if (!isUuid(id)) return json({ error: "Pedido não encontrado." }, 404);
  const order = await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first();
  if (!order) return json({ error: "Pedido não encontrado." }, 404);
  if (!order.deposit_id || order.status !== "pending") return json(publicOrder(order));
  if (!env.BLACKPIX_API_KEY || !env.BLACKPIX_API_KEY.startsWith("bpx_live_")) return json(publicOrder(order));
  if (!await reserveProviderSlot(env.DB)) return json(publicOrder(order));

  try {
    const response = await providerFetch(`${API}/deposits/${encodeURIComponent(order.deposit_id)}`, {
      headers: providerHeaders(env.BLACKPIX_API_KEY)
    });
    if (response.ok) {
      const payload = await response.json();
      const deposit = payload?.success === true ? payload.deposit : null;
      if (deposit?.id === order.deposit_id && deposit.amountCents === order.amount_cents &&
          ["pending", "paid", "expired", "cancelled"].includes(deposit.status)) {
        await env.DB.prepare(`UPDATE orders SET status = ?, pix_code = ?, expires_at = ?, paid_at = ?, updated_at = datetime('now')
          WHERE id = ? AND deposit_id = ? AND amount_cents = ?`)
          .bind(deposit.status, deposit.status === "pending" ? deposit.pixCopyPasteCode || order.pix_code : null,
            deposit.expiresAt || order.expires_at, deposit.paidAt || null, order.id, order.deposit_id, order.amount_cents).run();
      }
    }
  } catch { /* The next same-origin status check will retry. */ }
  const current = await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first();
  return json(publicOrder(current));
}
