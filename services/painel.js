// painel em png com a cara da don juan: titulo, numero grande, tabelas e barras por dia
const { C, W, PAD, esc, wrap } = require('./receipt.layout');
const { logo, renderPng } = require('./receipt.service');

const VERDE = '#00a88a';
const CARD_W = W - PAD * 2;
const DIR = PAD + CARD_W - 40; // valores encostam na direita
const txt = (x, y, tam, cor, t, extra = '') => `<text x="${x}" y="${y}" font-family="Inter" font-size="${tam}" fill="${cor}" ${extra}>${esc(t)}</text>`;
const MEIO = 'text-anchor="middle"';
const FIM = 'text-anchor="end"';

function cabecalho(titulo) {
  return `<rect width="${W}" height="250" fill="url(#hero)"/>
  <image href="data:image/png;base64,${logo()}" x="${(W - 330) / 2}" y="44" width="330" height="125" filter="url(#white)"/>
  ${txt(W / 2, 210, 22, '#94a3b8', titulo.toUpperCase(), `${MEIO} font-weight="600" letter-spacing="3"`)}`;
}

const moldura = (y, h, titulo) => `<rect x="${PAD}" y="${y}" width="${CARD_W}" height="${h}" rx="24" fill="${C.card}" stroke="${C.border}" stroke-width="2" filter="url(#shadow)"/>
  <rect x="${PAD}" y="${y + 24}" width="6" height="40" rx="3" fill="${C.accent}"/>
  ${txt(PAD + 40, y + 54, 24, C.primary, titulo.toUpperCase(), 'font-weight="800" letter-spacing="2"')}`;

// rows = [[rotulo, valor]]; o rotulo a esquerda e o valor a direita, com uma linha fina entre eles
function tabela(y, { titulo, rows }) {
  const out = [];
  let cy = y + 122;
  rows.forEach(([rotulo, valor], i) => {
    const linhas = wrap(valor, 30, CARD_W - 400);
    if (i) out.push(`<rect x="${PAD + 40}" y="${cy - 46}" width="${CARD_W - 80}" height="2" fill="${C.border}"/>`);
    out.push(txt(PAD + 40, cy, 27, C.muted, rotulo));
    linhas.forEach((l, j) => out.push(txt(DIR, cy + j * 38, 30, C.text, l, `${FIM} font-weight="600"`)));
    cy += 38 * linhas.length + 32;
  });
  const h = cy - y - 22;
  return { h, svg: [moldura(y, h, titulo), ...out].join('\n') };
}

// barra pra cima = lucro, pra baixo = prejuizo; com muitos dias so o melhor e o pior levam numero
function barras(y, { titulo, dias }) {
  const h = 430;
  const vals = dias.map((d) => d.valor);
  const [max, min] = [Math.max(...vals, 0), Math.min(...vals, 0)];
  const area = max && min ? 210 : 240;
  const zero = y + 118 + (max / (max - min || 1)) * area;
  const passo = (CARD_W - 80) / dias.length;
  const larg = Math.min(56, Math.max(8, passo - 6));
  const out = [];
  dias.forEach((d, i) => {
    const x = PAD + 40 + passo * (i + 0.5);
    const alt = (Math.abs(d.valor) / (max - min || 1)) * area;
    const cima = d.valor >= 0;
    const r = Math.min(4, alt / 2);
    const pe = cima ? zero - alt : zero + alt;
    const s = cima ? 1 : -1;
    if (alt >= 1) out.push(`<path d="M${x - larg / 2} ${zero}V${pe + s * r}Q${x - larg / 2} ${pe} ${x - larg / 2 + r} ${pe}H${x + larg / 2 - r}Q${x + larg / 2} ${pe} ${x + larg / 2} ${pe + s * r}V${zero}Z" fill="${cima ? VERDE : C.danger}"/>`);
    const extremo = d.valor && (d.valor === max || d.valor === min);
    if (dias.length <= 7 || extremo) out.push(txt(Math.min(Math.max(x, PAD + 90), DIR - 50), cima ? pe - 12 : pe + 30, 22, C.text, d.valor.toLocaleString('pt-BR', { maximumFractionDigits: 0 }), `${MEIO} font-weight="600"`));
    if (dias.length <= 7 || i % Math.ceil(dias.length / 10) === 0) out.push(txt(x, y + h - 28, 21, C.muted, d.rotulo, MEIO));
  });
  out.push(`<rect x="${PAD + 40}" y="${zero - 1}" width="${CARD_W - 80}" height="2" fill="#94a3b8"/>`);
  return { h, svg: [moldura(y, h, titulo), ...out].join('\n') };
}

// d = { titulo, selo, ruim, destaque, sub, blocos: [{ titulo, rows }] ou [{ titulo, dias }], rodape }
function painelSvg(d) {
  const cor = d.ruim ? C.danger : VERDE;
  const seloW = d.selo.length * 16 + 52;
  const p = [
    cabecalho(d.titulo),
    `<rect x="${(W - seloW) / 2}" y="282" width="${seloW}" height="52" rx="26" fill="${d.ruim ? C.danger : C.accent}" fill-opacity="0.15"/>`,
    txt(W / 2, 317, 22, cor, d.selo.toUpperCase(), `${MEIO} font-weight="800" letter-spacing="1"`),
    txt(W / 2, 430, d.destaque.length > 16 ? 70 : 92, C.primary, d.destaque, `${MEIO} font-weight="800" letter-spacing="-2"`),
    txt(W / 2, 488, 28, C.muted, d.sub, MEIO),
  ];
  let y = 540;
  for (const b of d.blocos) {
    const r = b.dias ? barras(y, b) : tabela(y, b);
    p.push(r.svg);
    y += r.h + 30;
  }
  y += 22;
  p.push(txt(W / 2, y, 22, C.muted, d.rodape, MEIO), `<rect y="${y + 44}" width="${W}" height="14" fill="${C.accent}"/>`);
  const H = y + 58;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs><linearGradient id="hero" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.primary}"/><stop offset="1" stop-color="${C.primaryLight}"/></linearGradient>
  <filter id="white"><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0"/></filter>
  <filter id="shadow" x="-5%" y="-5%" width="110%" height="120%"><feDropShadow dx="0" dy="4" stdDeviation="8" flood-color="#0f172a" flood-opacity="0.06"/></filter></defs>
  <rect width="${W}" height="${H}" fill="${C.bg}"/>
  ${p.join('\n  ')}
</svg>`;
}

const painel = (d) => renderPng(painelSvg(d));

module.exports = { painel };
