// comprovante da ordem de USDT (compra/venda p2p) na identidade da Don Juan
const { C, W, PAD, esc, money, dateTime, wrap } = require('./receipt.layout');
const { logo, renderPng } = require('./receipt.service');

const nfseCard = require('./receipt.nfse.card');

const qtd = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 8 });
const preco = (v) => 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

// seccoes do cartao, so com o que veio preenchido
function sections(p) {
  const c = p.client || {};
  return [
    { title: 'Dados da operação', rows: [
      ['Exchange', p.exchange],
      ['Nº da ordem', p.orderId],
      ['Taxa de câmbio', p.taxa],
      ['Cotação de referência', p.cotacaoRef],
      ['Apelido', p.nickname],
      ['Data da ordem', dateTime(p.date)],
    ] },
    { title: 'Cliente', rows: [
      ['Nome', c.name],
      ['Documento', c.doc],
      ['Instituição', c.institution],
      ['Chave Pix', c.pixKey],
    ] },
    { title: 'Pagamento', rows: [
      ['ID E2E', p.e2e],
    ] },
  ].map((s) => ({ ...s, rows: s.rows.filter(([, v]) => v != null && v !== '') })).filter((s) => s.rows.length);
}

function buildSvg(p) {
  const ativo = p.asset || 'USDT';
  const total = p.total != null ? p.total : Number(p.quantity) * Number(p.unitPrice);
  const op = `${p.side === 'venda' ? 'VENDA' : 'COMPRA'} DE ${ativo}`;
  const parts = [];
  let y = 0;

  // cabecalho azul com a logo em branco
  const headerH = 250;
  parts.push(`<rect width="${W}" height="${headerH}" fill="url(#hero)"/>`);
  const logoW = 330;
  const logoH = Math.round((logoW * 308) / 811);
  parts.push(`<image href="data:image/png;base64,${logo()}" x="${(W - logoW) / 2}" y="44" width="${logoW}" height="${logoH}" filter="url(#white)"/>`);
  parts.push(`<text x="${W / 2}" y="${headerH - 40}" text-anchor="middle" font-family="Inter" font-weight="600" font-size="22" letter-spacing="3" fill="#94a3b8">${esc(p.subtitle || 'COMPROVANTE DE ORDEM · CRIPTOATIVO')}</text>`);
  y = headerH + 56;

  // selo com a operacao
  const pill = p.pill || `${op} · CONCLUÍDA`;
  const pillW = pill.length * 15 + 48;
  parts.push(
    `<rect x="${(W - pillW) / 2}" y="${y - 38}" width="${pillW}" height="52" rx="26" fill="${C.accent}" fill-opacity="0.15"/>`,
    `<text x="${W / 2}" y="${y - 3}" text-anchor="middle" font-family="Inter" font-weight="800" font-size="22" letter-spacing="1" fill="#00a88a">${esc(pill)}</text>`
  );
  y += 70;

  // cartao destaque: quantidade a esquerda, total a direita
  const cardX = PAD;
  const cardW = W - PAD * 2;
  const heroH = 220;
  // destaque padrao (ativo/total) ou um custom vindo do payload (ex: BOB/BRL)
  const h = p.hero || {
    leftLabel: 'ATIVO NEGOCIADO',
    leftValue: `${esc(qtd(p.quantity))} <tspan font-size="32" fill="${C.accent}">${esc(ativo)}</tspan>`,
    leftSize: 58,
    leftSub: `Cotação ${esc(preco(p.unitPrice))} / ${esc(ativo)}`,
    rightLabel: `TOTAL ${p.totalLabel || (p.side === 'venda' ? 'RECEBIDO' : 'PAGO')}`,
    rightValue: esc(money(total)),
    rightSize: 54,
    rightSub: 'via Pix',
  };
  parts.push(`<rect x="${cardX}" y="${y}" width="${cardW}" height="${heroH}" rx="24" fill="${C.card}" stroke="${C.border}" stroke-width="2" filter="url(#shadow)"/>`);
  parts.push(
    `<text x="${cardX + 44}" y="${y + 54}" font-family="Inter" font-weight="600" font-size="22" letter-spacing="1" fill="${C.muted}">${esc(h.leftLabel)}</text>`,
    `<text x="${cardX + 44}" y="${y + 120}" font-family="Inter" font-weight="800" font-size="${h.leftSize || 54}" letter-spacing="-1" fill="${C.primary}">${h.leftValue}</text>`,
    `<text x="${cardX + 44}" y="${y + 168}" font-family="Inter" font-size="24" fill="${C.muted}">${esc(h.leftSub || '')}</text>`,
    `<text x="${cardX + cardW - 44}" y="${y + 54}" text-anchor="end" font-family="Inter" font-weight="600" font-size="22" letter-spacing="1" fill="${C.muted}">${esc(h.rightLabel)}</text>`,
    `<text x="${cardX + cardW - 44}" y="${y + 120}" text-anchor="end" font-family="Inter" font-weight="800" font-size="${h.rightSize || 54}" letter-spacing="-1" fill="${C.primary}">${h.rightValue}</text>`,
    `<text x="${cardX + cardW - 44}" y="${y + 168}" text-anchor="end" font-family="Inter" font-size="24" fill="${C.muted}">${esc(h.rightSub || '')}</text>`
  );
  y += heroH + 36;

  // cartoes das secoes
  const labelW = 290;
  const valueX = cardX + 40 + labelW;
  const valueMaxW = cardW - 80 - labelW;
  for (const sec of sections(p)) {
    const rowsSvg = [];
    let cy = 116;
    for (const [label, value] of sec.rows) {
      const lines = wrap(value, 28, valueMaxW);
      rowsSvg.push(`<text x="${cardX + 40}" y="${y + cy}" font-family="Inter" font-size="26" fill="${C.muted}">${esc(label)}</text>`);
      lines.forEach((ln, i) => rowsSvg.push(`<text x="${valueX}" y="${y + cy + i * 38}" font-family="Inter" font-weight="600" font-size="28" fill="${C.text}">${esc(ln)}</text>`));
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

  // cartao da NFS-e com cara de documento fiscal
  if (p.nfse) {
    const card = nfseCard(p.nfse, cardX, y, cardW);
    parts.push(...card.parts);
    y += card.height + 32;
  }

  // rodape
  y += 16;
  const foot = p.footer || [
    'Comprovante da ordem de criptoativo emitido pela DonJuan com os dados da',
    'exchange. A liquidação em reais pode ser conferida pelo ID E2E no Banco Central.',
  ];
  if (p.nfse) foot.push('Tributos recolhidos e discriminados conforme a NFS-e emitida para a operação.');
  foot.forEach((ln, i) => parts.push(`<text x="${W / 2}" y="${y + i * 34}" text-anchor="middle" font-family="Inter" font-size="22" fill="${C.muted}">${esc(ln)}</text>`));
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

// Retorna o PNG (Buffer) do comprovante de uma ordem de USDT
const usdtOrderReceipt = (payload) => renderPng(buildSvg(payload));

module.exports = { usdtOrderReceipt };
