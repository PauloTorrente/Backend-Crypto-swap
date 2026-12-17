// relatorio dos anuncios p2p que formam o cambio, uma mensagem por moeda
const { escapeHtml: esc } = require('../format');
const { n, LADOS } = require('./texto');

const curto = (v) => (v >= 1000 ? `${n(v / 1000, v % 1000 ? 1 : 0)}k` : n(v, 0));

function linha(a, i) {
  const feitos = a.pedidos ? ` · ${a.pedidos} ordens, ${n(a.taxa, 0)}%` : '';
  const pago = a.bancos ? ` · ${esc(a.bancos.slice(0, 40))}` : '';
  return `${i + 1}. <b>${n(a.price, 3)}</b> · ${esc(String(a.nick || '-').slice(0, 16))} · ${curto(a.min)} a ${curto(a.max)}${feitos}${pago}`;
}

function fonte(f) {
  if (!f.ads) return `\n<b>${f.exchange.toUpperCase()}</b>: preço do livro spot, ${n(f.buy)} / ${n(f.sell)}`;
  return ['buy', 'sell'].map((l) => {
    const ads = f.ads[l];
    if (!ads.length) return `\n<b>${f.exchange.toUpperCase()}</b> · ${LADOS[l]}\n⚠️ Nenhum anúncio bom agora, usei o preço do USDT na Binance: <b>${n(f[l])}</b>`;
    const fora = f.semFiltro && f.semFiltro[l] ? '\n⚠️ Nenhum aceita o valor mínimo/máximo do filtro, usei os primeiros da página.' : '';
    return `\n<b>${f.exchange.toUpperCase()}</b> · ${LADOS[l]} · mediana <b>${n(f[l])}</b>${fora}\n${ads.map(linha).join('\n')}`;
  }).join('\n');
}

function moeda(m, cod, limites) {
  const { minAte, maxDesde, longe } = limites[cod];
  const regra = longe ? `que aceita ${curto(minAte)} ${cod} e está até ${n(longe * 100, 0)}% do preço do USDT na Binance` : `com mínimo até ${curto(minAte)} e máximo desde ${curto(maxDesde)} ${cod}`;
  const nomes = m[cod].fontes.map((f) => `(${n(f.buy)} + ${n(f.sell)}) ÷ 2`).join(' e ');
  return `📋 <b>USDT em ${cod}: ${n(m[cod].mid)}</b>\nMédia de ${nomes}\n` +
    `<i>Só entra anúncio ${regra}.</i>\n${m[cod].fontes.map(fonte).join('\n')}`;
}

// a conta final, com os numeros de cada moeda
const conta = (m) =>
  `🧮 <b>A conta</b>\n${n(m.BOB.mid)} BOB ÷ ${n(m.BRL.mid)} BRL = <b>${n(m.mid)}</b>\n` +
  `BOB → BRL: ${n(m.mid)} + ${n(m.margin, 3)} = <b>${n(m.BOB_BRL)}</b>\nBRL → BOB: ${n(m.mid)} - ${n(m.margin, 3)} = <b>${n(m.BRL_BOB)}</b>`;

// telegram aceita 4096 por mensagem, corta entre as linhas
function partes(texto, max = 3800) {
  const out = [''];
  for (const l of texto.split('\n')) {
    if (out[out.length - 1].length + l.length + 1 > max) out.push('');
    out[out.length - 1] += `${l}\n`;
  }
  return out.map((t) => t.trim()).filter(Boolean);
}

const relatorio = (m, limites) => [...partes(moeda(m, 'BOB', limites)), ...partes(moeda(m, 'BRL', limites)), conta(m)];

module.exports = { relatorio };
