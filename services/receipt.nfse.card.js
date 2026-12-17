// cartao da NFS-e com cara de documento fiscal, na identidade DonJuan
const { C, esc, money } = require('./receipt.layout');

// desenha o cartao da nota e devolve as partes svg + a altura usada
function nfseCard(n, x, y, w) {
  const pad = 40, headerH = 70;
  const innerW = w - pad * 2;
  const colGap = 32, colW = (innerW - colGap) / 2;
  const content = [];
  let yy = y + headerH + 48;

  // desenha um campo (rotulo pequeno em cima, valor embaixo)
  const field = (label, value, fx) => content.push(
    `<text x="${fx}" y="${yy}" font-family="Inter" font-weight="700" font-size="18" letter-spacing="1.5" fill="${C.muted}">${esc(label)}</text>`,
    `<text x="${fx}" y="${yy + 34}" font-family="Inter" font-weight="600" font-size="26" fill="${C.text}">${esc(value)}</text>`
  );

  // prestador ocupa a linha inteira; o resto em grade de 2 colunas
  if (n.prestador) { field('PRESTADOR', n.prestador, x + pad); yy += 82; }
  const grid = [
    ['CNPJ', n.cnpj],
    ['CÓDIGO DE VERIFICAÇÃO', n.codigoVerificacao],
    ['EMISSÃO', n.emissao],
    ['MUNICÍPIO', n.municipio],
    ['REGIME', n.regime || 'Simples Nacional'],
  ].filter(([, v]) => v != null && v !== '');
  for (let i = 0; i < grid.length; i += 2) {
    grid.slice(i, i + 2).forEach(([label, value], j) => field(label, value, x + pad + j * (colW + colGap)));
    yy += 82;
  }
  yy += 6;

  // painel de discriminacao dos tributos
  const panelX = x + pad, panelW = innerW, pp = 28, lineH = 46;
  const lines = [];
  if (n.valorServico != null) lines.push(['Valor do serviço', money(n.valorServico)]);
  for (const t of n.tributos || []) {
    const rot = t.aliquota ? `${t.nome} (${t.aliquota})` : t.nome;
    lines.push([rot, t.valor != null ? money(t.valor) : t.texto]);
  }
  const hasTotal = n.totalTributos != null;
  const panelH = pp + 44 + lines.length * lineH + (hasTotal ? 66 : 0) + pp - 14;
  const py = yy;
  content.push(`<rect x="${panelX}" y="${py}" width="${panelW}" height="${panelH}" rx="16" fill="#f8fafc" stroke="${C.border}" stroke-width="1.5"/>`);
  let ly = py + pp + 30;
  content.push(`<text x="${panelX + pp}" y="${ly}" font-family="Inter" font-weight="800" font-size="20" letter-spacing="1.5" fill="${C.primary}">DISCRIMINAÇÃO DE TRIBUTOS</text>`);
  ly += 44;
  for (const [label, value] of lines) {
    content.push(
      `<text x="${panelX + pp}" y="${ly}" font-family="Inter" font-size="25" fill="${C.muted}">${esc(label)}</text>`,
      `<text x="${panelX + panelW - pp}" y="${ly}" text-anchor="end" font-family="Inter" font-weight="600" font-size="25" fill="${C.text}">${esc(value)}</text>`
    );
    ly += lineH;
  }
  if (hasTotal) {
    content.push(`<line x1="${panelX + pp}" y1="${ly - 22}" x2="${panelX + panelW - pp}" y2="${ly - 22}" stroke="${C.border}" stroke-width="1.5"/>`);
    ly += 16;
    content.push(
      `<text x="${panelX + pp}" y="${ly}" font-family="Inter" font-weight="800" font-size="26" fill="${C.primary}">Total de tributos</text>`,
      `<text x="${panelX + panelW - pp}" y="${ly}" text-anchor="end" font-family="Inter" font-weight="800" font-size="28" fill="#00a88a">${esc(money(n.totalTributos))}</text>`
    );
  }
  yy = py + panelH + 36;

  // nota de rodape do documento fiscal
  content.push(`<text x="${x + pad}" y="${yy}" font-family="Inter" font-size="19" fill="${C.muted}">${esc('Documento fiscal eletrônico — autenticidade verificável no portal nacional da NFS-e.')}</text>`);
  yy += 30;

  const height = yy - y + 12;
  // fundo do cartao + faixa azul do cabecalho (desenhados por baixo do conteudo)
  const head = [
    `<rect x="${x}" y="${y}" width="${w}" height="${height}" rx="24" fill="${C.card}" stroke="${C.border}" stroke-width="2" filter="url(#shadow)"/>`,
    `<path d="M${x + 24} ${y} h${w - 48} a24 24 0 0 1 24 24 v${headerH - 24} h${-w} v${-(headerH - 24)} a24 24 0 0 1 24 -24 z" fill="${C.primary}"/>`,
    `<text x="${x + pad}" y="${y + 44}" font-family="Inter" font-weight="800" font-size="23" letter-spacing="1.5" fill="#ffffff">NOTA FISCAL DE SERVIÇO · NFS-e</text>`,
    `<text x="${x + w - pad}" y="${y + 44}" text-anchor="end" font-family="Inter" font-weight="800" font-size="24" fill="${C.accent}">Nº ${esc(n.numero || '—')}</text>`,
  ];
  return { parts: [...head, ...content], height };
}

module.exports = nfseCard;
