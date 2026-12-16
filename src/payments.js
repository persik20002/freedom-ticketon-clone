'use strict';
const crypto = require('node:crypto');

/**
 * CrocoPay "Express" hosted payment form adapter.
 * Docs: POST https://crocopay.tech/api/v2/initiate-payment (form-urlencoded)
 * Returns { redirect_url } on success.
 */
async function createCrocopayPaymentLink({ settings, order, baseUrl }) {
  const clientId = settings.crocopay_client_id;
  const clientSecret = settings.crocopay_client_secret;
  if (!clientId || !clientSecret) return { ok: false, error: 'crocopay_not_configured' };
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    amount: String(order.total_kzt),
    currency: 'KZT',
    successUrl: `${baseUrl}/${order.locale}/ticket/${order.public_token}`,
    cancelUrl: `${baseUrl}/${order.locale}/payment/${order.public_token}`,
    callbackUrl: `${baseUrl}/webhooks/crocopay?order=${encodeURIComponent(order.public_token)}`,
  });
  try {
    const response = await fetch('https://crocopay.tech/api/v2/initiate-payment', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(15000),
    });
    const text = await response.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return { ok: false, error: `bad_response_${response.status}` };
    }
    if (data && data.status === 'success' && data.redirect_url) {
      return { ok: true, redirectUrl: data.redirect_url };
    }
    return { ok: false, error: (data && data.message) || `http_${response.status}` };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

/**
 * Verify CrocoPay callback signature:
 * HMAC_SHA256(`${timestamp}|${subtotal}|${percentage}|${charge_percentage}|${charge_fixed}|${total}`, client_secret)
 */
function verifyCrocopayWebhook(secret, payload) {
  if (!secret || !payload || typeof payload.sign !== 'string') return false;
  const base = [
    payload.timestamp,
    payload.subtotal,
    payload.percentage,
    payload.charge_percentage,
    payload.charge_fixed,
    payload.total,
  ].join('|');
  const expected = crypto.createHmac('sha256', secret).update(base).digest('hex');
  const actual = payload.sign;
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(actual, 'utf8'), Buffer.from(expected, 'utf8'));
}

module.exports = { createCrocopayPaymentLink, verifyCrocopayWebhook };
