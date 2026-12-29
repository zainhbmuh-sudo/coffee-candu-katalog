// POST /api/qris  { invoice, amount, name?, phone? }
//   -> membuat pembayaran DOKU Checkout khusus QRIS (nominal otomatis),
//      mengembalikan { ok:true, paymentUrl, invoice }
// GET  /api/qris?invoice=...  -> { ok:true, status } cek status ke DOKU.
// Bila env DOKU belum diisi, balas 503 { ok:false, kode:'belum_dikonfigurasi' }
// supaya katalog memakai QRIS statis sebagai cadangan.
const { panggilDoku } = require('./_doku');

const INVOICE_OK = /^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      const invoice = String((req.query && req.query.invoice) || '');
      if (!INVOICE_OK.test(invoice)) return res.status(400).json({ ok: false, pesan: 'invoice tidak valid' });
      const data = await panggilDoku('GET', '/orders/v1/status/' + encodeURIComponent(invoice));
      const status = (data && data.transaction && data.transaction.status) || 'PENDING';
      return res.status(200).json({ ok: true, invoice, status });
    }

    if (req.method !== 'POST') return res.status(405).json({ ok: false, pesan: 'method tidak didukung' });

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const invoice = String(body.invoice || '');
    const amount = Math.round(Number(body.amount) || 0);
    if (!INVOICE_OK.test(invoice)) return res.status(400).json({ ok: false, pesan: 'invoice tidak valid' });
    if (!(amount >= 1000 && amount <= 10000000)) return res.status(400).json({ ok: false, pesan: 'nominal tidak valid' });

    const asal = 'https://coffee-candu-katalog.vercel.app';
    const payload = {
      order: {
        amount,
        invoice_number: invoice,
        currency: 'IDR',
        callback_url: asal + '/',
        callback_url_result: asal + '/',
        language: 'ID',
        auto_redirect: true,
      },
      payment: {
        payment_due_date: 30,
        payment_method_types: ['QRIS'],
      },
      customer: {
        name: String(body.name || 'Pelanggan Coffee Candu').slice(0, 100),
        phone: String(body.phone || '').replace(/[^\d]/g, '').slice(0, 20) || undefined,
      },
      additional_info: {
        override_notification_url: asal + '/api/qris-notify',
      },
    };

    const data = await panggilDoku('POST', '/checkout/v1/payment', payload);
    const paymentUrl = data && data.response && data.response.payment && data.response.payment.url;
    if (!paymentUrl) return res.status(502).json({ ok: false, pesan: 'DOKU tidak mengembalikan tautan pembayaran' });
    return res.status(200).json({ ok: true, invoice, amount, paymentUrl });
  } catch (e) {
    if (e && e.kode === 'belum_dikonfigurasi') {
      return res.status(503).json({ ok: false, kode: 'belum_dikonfigurasi', pesan: 'QRIS DOKU belum diaktifkan' });
    }
    console.error('api/qris gagal:', e && e.message, e && e.detail ? JSON.stringify(e.detail).slice(0, 500) : '');
    return res.status(502).json({ ok: false, pesan: 'Pembayaran DOKU sedang tidak tersedia' });
  }
};
