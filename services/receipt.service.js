// comprovante do pix enviado em png, com a cara do site
const fs = require('fs');
const path = require('path');
const { C, W, PAD, esc, money, dateTime, wrap, sectionsFrom } = require('./receipt.layout');

const ASSETS = path.join(__dirname, '..', 'assets');

const FONT_FILES = ['Inter-Regular.ttf', 'Inter-SemiBold.ttf', 'Inter-ExtraBold.ttf'].map((f) =>
  path.join(ASSETS, 'fonts', f)
);

let logoB64 = null;

const logo = () => (logoB64 ??= fs.readFileSync(path.join(ASSETS, 'logo.png')).toString('base64'));

function buildSvg(p) {
  const amount = (p.amount && p.amount.value) ?? p.amount;
  const parts = [];
  let y = 0;

  // ---- cabeçalho azul com logo em branco
  const headerH = 250;
  parts.push(`<rect width="${W}" height="${headerH}" fill="url(#hero)"/>`);
  const logoW = 330;
  const logoH = Math.round((logoW * 308) / 811);
  parts.push(
    `<image href="data:image/png;base64,${logo()}" x="${(W - logoW) / 2}" y="44" width="${logoW}" height="${logoH}" filter="url(#white)"/>`
  );
  parts.push(
    `<text x="${W / 2}" y="${headerH - 40}" text-anchor="middle" font-family="Inter" font-weight="600" font-size="22" letter-spacing="3" fill="#94a3b8">COMPROVANTE DE TRANSFERÊNCIA PIX</text>`
  );
  y = headerH + 70;

  // ---- selo + valor + data
  const pill = 'PIX ENVIADO · CONCLUÍDO';
  const pillW = pill.length * 15 + 48;
  parts.push(
    `<rect x="${(W - pillW) / 2}" y="${y - 38}" width="${pillW}" height="52" rx="26" fill="${C.accent}" fill-opacity="0.15"/>`,
    `<text x="${W / 2}" y="${y - 3}" text-anchor="middle" font-family="Inter" font-weight="800" font-size="22" letter-spacing="1" fill="#00a88a">${esc(pill)}</text>`
  );
  y += 110;
  parts.push(
    `<text x="${W / 2}" y="${y}" text-anchor="middle" font-family="Inter" font-weight="800" font-size="92" letter-spacing="-2" fill="${C.primary}">${esc(money(amount))}</text>`
  );
  y += 58;
  parts.push(
    `<text x="${W / 2}" y="${y}" text-anchor="middle" font-family="Inter" font-size="28" fill="${C.muted}">${esc(dateTime(p.paidAt || p.updatedAt))}</text>`
  );
  y += 60;

  // ---- cartões
  const cardX = PAD;
  const cardW = W - PAD * 2;
  const labelW = 290;
  const valueX = cardX + 40 + labelW;
  const valueMaxW = cardW - 80 - labelW;
  for (const sec of sectionsFrom(p)) {
    const rowsSvg = [];
    let cy = 116;
    for (const [label, value] of sec.rows) {
      const lines = wrap(value, 28, valueMaxW);
      rowsSvg.push(
        `<text x="${cardX + 40}" y="${y + cy}" font-family="Inter" font-size="26" fill="${C.muted}">${esc(label)}</text>`
      );
      lines.forEach((ln, i) =>
        rowsSvg.push(
          `<text x="${valueX}" y="${y + cy + i * 38}" font-family="Inter" font-weight="600" font-size="28" fill="${C.text}">${esc(ln)}</text>`
        )
      );
      cy += 38 * lines.length + 22;
    }
    const cardH = cy + 6;
    parts.push(
      `<rect x="${cardX}" y="${y}" width="${cardW}" height="${cardH}" rx="24" fill="${C.card}" stroke="${C.border}" stroke-width="2" filter="url(#shadow)"/>`,
      `<rect x="${cardX}" y="${y + 24}" width="6" height="40" rx="3" fill="${C.accent}"/>`,
      `<text x="${cardX + 40}" y="${y + 54}" font-family="Inter" font-weight="800" font-size="24" letter-spacing="2" fill="${C.primary}">${esc(sec.title.toUpperCase())}</text>`,
      ...rowsSvg
    );
    y += cardH + 32;
  }

  // ---- rodapé
  y += 16;
  const foot = [
    'Comprovante emitido pela DonJuan com os dados enviados pela instituição',
    'de pagamento. A transação pode ser confirmada pelo ID E2E no Banco Central.',
  ];
  foot.forEach((ln, i) =>
    parts.push(
      `<text x="${W / 2}" y="${y + i * 34}" text-anchor="middle" font-family="Inter" font-size="22" fill="${C.muted}">${esc(ln)}</text>`
    )
  );
  y += foot.length * 34 + 40;
  parts.push(`<rect y="${y}" width="${W}" height="14" fill="${C.accent}"/>`);
  const H = y + 14;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="hero" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${C.primary}"/><stop offset="1" stop-color="${C.primaryLight}"/>
    </linearGradient>
    <filter id="white"><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0"/></filter>
    <filter id="shadow" x="-5%" y="-5%" width="110%" height="120%">
      <feDropShadow dx="0" dy="4" stdDeviation="8" flood-color="#0f172a" flood-opacity="0.06"/>
    </filter>
  </defs>
  <rect width="${W}" height="${H}" fill="${C.bg}"/>
  ${parts.join('\n  ')}
</svg>`;
}

// transforma um svg em png (Buffer) com as fontes Inter
function renderPng(svg) {
  const { Resvg } = require('@resvg/resvg-js'); // aqui dentro: se faltar no servidor so o comprovante falha, o bot sobe
  const resvg = new Resvg(svg, {
    font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: 'Inter' },
  });
  return resvg.render().asPng();
}

// Retorna o PNG (Buffer) do comprovante de um Pix enviado
const pixSentReceipt = (payload) => renderPng(buildSvg(payload));

module.exports = { pixSentReceipt, renderPng, logo };
