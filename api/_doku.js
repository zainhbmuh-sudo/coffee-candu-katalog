// Pembantu DOKU Checkout (Non-SNAP, signature HMAC-SHA256).
// Kredensial hanya dari environment variable Vercel, tidak pernah di kode.
const crypto = require('crypto');

function konfigurasi() {
  const clientId = process.env.DOKU_CLIENT_ID || '';
  const secretKey = process.env.DOKU_SECRET_KEY || '';
  const sandbox = String(process.env.DOKU_ENV || 'production').toLowerCase() === 'sandbox';
  return {
    clientId,
    secretKey,
    // Opsional: hanya dibutuhkan jalur SNAP QRIS, tidak dipakai Checkout.
    merchantId: process.env.DOKU_MERCHANT_ID || '',
    base: sandbox ? 'https://api-sandbox.doku.com' : 'https://api.doku.com',
    siap: Boolean(clientId && secretKey),
  };
}

function tandaTangan(cfg, target, bodyText, requestId, timestamp) {
  let komponen = [
    'Client-Id:' + cfg.clientId,
    'Request-Id:' + requestId,
    'Request-Timestamp:' + timestamp,
    'Request-Target:' + target,
  ].join('\n');
  if (bodyText) {
    const digest = crypto.createHash('sha256').update(bodyText, 'utf8').digest('base64');
    komponen += '\nDigest:' + digest;
  }
  return 'HMACSHA256=' + crypto.createHmac('sha256', cfg.secretKey).update(komponen, 'utf8').digest('base64');
}

async function panggilDoku(method, target, body) {
  const cfg = konfigurasi();
  if (!cfg.siap) {
    const err = new Error('DOKU belum dikonfigurasi');
    err.kode = 'belum_dikonfigurasi';
    throw err;
  }
  const requestId = crypto.randomUUID();
  const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const bodyText = body ? JSON.stringify(body) : '';
  const headers = {
    'Client-Id': cfg.clientId,
    'Request-Id': requestId,
    'Request-Timestamp': timestamp,
    Signature: tandaTangan(cfg, target, bodyText, requestId, timestamp),
  };
  if (bodyText) headers['Content-Type'] = 'application/json';
  const r = await fetch(cfg.base + target, { method, headers, body: bodyText || undefined });
  const teks = await r.text();
  let data = null;
  try { data = JSON.parse(teks); } catch (e) { /* biarkan null */ }
  if (!r.ok) {
    const err = new Error('DOKU menolak permintaan (' + r.status + ')');
    err.kode = 'doku_error';
    err.status = r.status;
    err.detail = data;
    throw err;
  }
  return data;
}

function verifikasiNotifikasi(req, rawBody, target) {
  const cfg = konfigurasi();
  if (!cfg.siap) return false;
  const h = req.headers || {};
  const clientId = h['client-id'];
  const requestId = h['request-id'];
  const timestamp = h['request-timestamp'];
  const signature = h['signature'];
  if (!clientId || !requestId || !timestamp || !signature) return false;
  if (clientId !== cfg.clientId) return false;
  const diharapkan = tandaTangan(cfg, target, rawBody, requestId, timestamp);
  const a = Buffer.from(String(signature));
  const b = Buffer.from(diharapkan);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { konfigurasi, panggilDoku, verifikasiNotifikasi };
