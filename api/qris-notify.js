// Webhook notifikasi pembayaran DOKU: POST /api/qris-notify
// - Verifikasi signature HMAC-SHA256 dengan raw body.
// - Bila status SUCCESS dan env SUPABASE_URL + SUPABASE_SERVICE_KEY tersedia,
//   tandai pesanan_online terkait sebagai lunas di Supabase.
// - Selalu balas 200 untuk notifikasi yang sah agar DOKU tidak mengulang.
const { verifikasiNotifikasi } = require('./_doku');

async function bacaRawBody(req) {
  if (typeof req.body === 'string') return req.body;
  const potongan = [];
  for await (const c of req) potongan.push(Buffer.isBuffer(c) ? c : Buffer.from(String(c)));
  return Buffer.concat(potongan).toString('utf8');
}

async function tandaiLunas(invoice, notifikasi) {
  const url = process.env.SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_KEY || '';
  if (!url || !key) {
    console.log('qris-notify: pembayaran sukses', invoice, '(Supabase service key belum diisi, tidak menandai)');
    return false;
  }
  const headers = {
    apikey: key,
    Authorization: 'Bearer ' + key,
    'Content-Type': 'application/json',
  };
  const q = '/rest/v1/kv?col=eq.pesanan_online&id=eq.' + encodeURIComponent(invoice) + '&select=data';
  const r = await fetch(url + q, { headers });
  if (!r.ok) throw new Error('baca pesanan gagal ' + r.status);
  const rows = await r.json();
  if (!rows.length) {
    console.log('qris-notify: pesanan tidak ditemukan', invoice);
    return false;
  }
  const data = rows[0].data || {};
  if (data.status === 'lunas') return true; // idempoten
  const baru = {
    ...data,
    status: 'lunas',
    pembayaran: 'QRIS DOKU',
    dibayarPada: new Date().toISOString(),
    doku: {
      invoice,
      amount: notifikasi && notifikasi.order && notifikasi.order.amount,
      channel: notifikasi && notifikasi.channel && notifikasi.channel.id,
    },
  };
  const u = await fetch(url + '/rest/v1/kv?col=eq.pesanan_online&id=eq.' + encodeURIComponent(invoice), {
    method: 'PATCH',
    headers: { ...headers, Prefer: 'return=minimal' },
    body: JSON.stringify({ data: baru, updated_at: new Date().toISOString() }),
  });
  if (!u.ok) throw new Error('tandai lunas gagal ' + u.status);
  return true;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  let raw = '';
  try {
    raw = await bacaRawBody(req);
  } catch (e) {
    return res.status(400).json({ ok: false });
  }
  if (!verifikasiNotifikasi(req, raw, '/api/qris-notify')) {
    console.warn('qris-notify: signature tidak sah, ditolak');
    return res.status(401).json({ ok: false });
  }
  let notifikasi = {};
  try { notifikasi = JSON.parse(raw || '{}'); } catch (e) { /* abaikan */ }
  const status = notifikasi.transaction && notifikasi.transaction.status;
  const invoice = notifikasi.order && notifikasi.order.invoice_number;
  try {
    if (status === 'SUCCESS' && invoice) await tandaiLunas(String(invoice), notifikasi);
    else console.log('qris-notify:', status || 'tanpa status', invoice || '');
  } catch (e) {
    // Tetap 200: status juga bisa dicek lewat /api/qris?invoice=...
    console.error('qris-notify gagal menandai:', e && e.message);
  }
  return res.status(200).json({ ok: true });
};

// Raw body wajib untuk verifikasi signature.
module.exports.config = { api: { bodyParser: false } };
