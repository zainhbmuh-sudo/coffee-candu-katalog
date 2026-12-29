const fs = require('fs');
const sharp = require('sharp');

(async () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const m = html.match(/class="logo" src="data:image\/png;base64,([^"]+)"/);
  if (!m) throw new Error('Logo tidak ditemukan di index.html');
  const logoBuf = Buffer.from(m[1], 'base64');

  const logoOg = await sharp(logoBuf).trim().resize({ width: 620 }).png().toBuffer();
  const meta = await sharp(logoOg).metadata();

  const bg = Buffer.from(`<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
    <rect width="1200" height="630" fill="#f6f2e9"/>
    <rect y="512" width="1200" height="8" fill="#d9b76e"/>
    <rect y="520" width="1200" height="110" fill="#073d35"/>
    <text x="600" y="468" text-anchor="middle" font-family="Georgia, serif" font-size="64" font-weight="bold" fill="#073d35">Pesan Online</text>
    <text x="600" y="588" text-anchor="middle" font-family="Georgia, serif" font-size="34" fill="#f6f2e9">Kopi yang bikin rindu · Intan Sari</text>
  </svg>`);

  await sharp(bg)
    .composite([{ input: logoOg, left: Math.round((1200 - meta.width) / 2), top: 36 }])
    .jpeg({ quality: 88 })
    .toFile('og-image.jpg');

  const logoIkon = await sharp(logoBuf).trim().resize({ width: 460 }).png().toBuffer();
  const metaIkon = await sharp(logoIkon).metadata();
  const bgIkon = Buffer.from(`<svg width="512" height="512" xmlns="http://www.w3.org/2000/svg"><rect width="512" height="512" fill="#f6f2e9"/></svg>`);
  await sharp(bgIkon)
    .composite([{ input: logoIkon, left: Math.round((512 - metaIkon.width) / 2), top: Math.round((512 - metaIkon.height) / 2) }])
    .png()
    .toFile('ikon.png');

  console.log('og-image.jpg dan ikon.png dibuat');
})();
