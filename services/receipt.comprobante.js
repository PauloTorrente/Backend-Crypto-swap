// comprovante de cambio com cara de documento: numero, emissor, cliente, detalhe e destinatario
const { C, W, PAD, esc, wrap } = require('./receipt.layout');
const { logo, renderPng } = require('./receipt.service');
const nfseCard = require('./receipt.nfse.card');

const X = PAD;
const R = W - PAD; // borda direita
const LARG = R - X;

const txt = (x, y, t, { size = 26, peso = 400, cor = C.text, fim, meio, esp = 0 } = {}) =>
  `<text x="${x}" y="${y}" font-family="Inter" font-weight="${peso}" font-size="${size}"${esp ? ` letter-spacing="${esp}"` : ''}${fim ? ' text-anchor="end"' : meio ? ' text-anchor="middle"' : ''} fill="${cor}">${esc(t)}</text>`;

// faixa azul com a logo de um lado e o titulo com numero do outro
function cabecalho(d) {
  return [
    `<rect width="${W}" height="230" fill="url(#hero)"/>`,
    `<rect y="230" width="${W}" height="8" fill="${C.accent}"/>`,
    `<image href="data:image/png;base64,${logo()}" x="${X}" y="58" width="300" height="114" filter="url(#white)"/>`,
    txt(R, 88, d.titulo, { size: 32, peso: 800, cor: '#ffffff', fim: true, esp: 1 }),
    txt(R, 132, `${d.t.numero} ${d.numero}`, { size: 27, peso: 600, cor: C.accent, fim: true }),
    txt(R, 172, d.data, { size: 22, cor: '#cbd5e1', fim: true }),
  ];
}

// titulo da secao com a linha embaixo
const secao = (titulo, y) => [
  txt(X, y, titulo.toUpperCase(), { size: 21, peso: 800, cor: C.primary, esp: 2 }),
  `<line x1="${X}" y1="${y + 18}" x2="${R}" y2="${y + 18}" stroke="${C.primary}" stroke-width="2"/>`,
];

// linhas nome/valor, quebra o valor se for comprido; devolve onde parou
function linhas(rows, y, parts) {
  for (const [nome, valor] of rows) {
    const vs = wrap(valor, 26, LARG - 320);
    parts.push(txt(X, y, nome, { size: 25, cor: C.muted }));
    vs.forEach((v, i) => parts.push(txt(X + 320, y + i * 36, v, { peso: 600 })));
    y += vs.length * 36 + 16;
  }
  return y;
}

// quadro com os valores da operacao, o que o cliente recebe em destaque
function quadro(d, y) {
  const linha = (i, nome, valor) => [
    txt(X + 36, y + 58 + i * 74, nome, { size: 26, cor: C.muted }),
    txt(R - 36, y + 58 + i * 74, valor, { size: 30, peso: 600, fim: true }),
    `<line x1="${X}" y1="${y + 90 + i * 74}" x2="${R}" y2="${y + 90 + i * 74}" stroke="${C.border}" stroke-width="2"/>`,
  ];
  const base = y + 16 + d.valores.length * 74;
  return {
    fim: base + 124,
    parts: [
      `<rect x="${X}" y="${y}" width="${LARG}" height="${base + 124 - y}" rx="14" fill="#ffffff"/>`,
      ...d.valores.flatMap(([nome, valor], i) => linha(i, nome, valor)),
      `<path d="M${X} ${base} h${LARG} v110 a14 14 0 0 1 -14 14 h-${LARG - 28} a14 14 0 0 1 -14 -14 z" fill="${C.primary}"/>`,
      txt(X + 36, base + 72, d.total[0], { size: 26, peso: 600, cor: '#ffffff' }),
      txt(R - 36, base + 78, d.total[1], { size: 48, peso: 800, cor: '#ffffff', fim: true, esp: -1 }),
      `<rect x="${X}" y="${y}" width="${LARG}" height="${base + 124 - y}" rx="14" fill="none" stroke="${C.border}" stroke-width="2"/>`,
    ],
  };
}

function buildSvg(d) {
  const parts = cabecalho(d);
  let y = 296;
  // emissor de um lado, estado do outro
  parts.push(txt(X, y, d.emissor[0], { size: 27, peso: 800, cor: C.primary }));
  d.emissor.slice(1).forEach((l, i) => parts.push(txt(X, y + 34 + i * 32, l, { size: 22, cor: C.muted })));
  const selo = d.t.estado.length * 16 + 52;
  parts.push(
    `<rect x="${R - selo}" y="${y - 30}" width="${selo}" height="50" rx="8" fill="${C.accent}" fill-opacity="0.12" stroke="#00a88a" stroke-width="2"/>`,
    txt(R - selo / 2, y + 3, d.t.estado, { size: 22, peso: 800, cor: '#00866f', meio: true, esp: 1 })
  );
  y += 144;

  for (const s of d.secoes) {
    const rows = s.rows.filter(([, v]) => v != null && v !== '');
    if (!s.quadro && !rows.length) continue;
    parts.push(...secao(s.titulo, y));
    if (s.quadro) {
      const q = quadro(d, y + 42);
      parts.push(...q.parts);
      y = q.fim + 62;
    } else y = linhas(rows, y + 64, parts) + 34;
  }
  if (d.nfse) {
    const card = nfseCard(d.nfse, X, y, LARG);
    parts.push(...card.parts);
    y += card.height + 50;
  }

  parts.push(`<line x1="${X}" y1="${y - 16}" x2="${R}" y2="${y - 16}" stroke="${C.border}" stroke-width="2"/>`);
  y += 24;
  d.rodape.forEach((l, i) => parts.push(txt(X, y + i * 30, l, { size: 20, cor: C.muted })));
  y += d.rodape.length * 30 + 20;
  parts.push(`<rect y="${y}" width="${W}" height="14" fill="${C.primary}"/>`);
  const H = y + 14;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="hero" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${C.primary}"/><stop offset="1" stop-color="${C.primaryLight}"/>
    </linearGradient>
    <filter id="white"><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0"/></filter>
    <filter id="shadow"><feDropShadow dx="0" dy="4" stdDeviation="8" flood-color="#0f172a" flood-opacity="0.06"/></filter>
  </defs>
  <rect width="${W}" height="${H}" fill="#fbfcfd"/>
  ${parts.join('\n  ')}
</svg>`;
}

// Retorna o PNG (Buffer) do comprovante de cambio
const comprobante = (d) => renderPng(buildSvg(d));

module.exports = { comprobante };
