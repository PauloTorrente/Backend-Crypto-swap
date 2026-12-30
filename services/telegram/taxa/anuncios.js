// relatorio dos anuncios p2p que formam o cambio, uma mensagem por moeda
const { escapeHtml: esc, recolhido } = require('../format');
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

// uma linha com o preco da moeda e os anuncios recolhidos embaixo
function moeda(m, cod, limites) {
  const { minAte, maxDesde, longe } = limites[cod];
  const regra = longe ? `que aceita ${curto(minAte)} ${cod} e está até ${n(longe * 100, 0)}% do preço do USDT na Binance` : `com mínimo até ${curto(minAte)} e máximo desde ${curto(maxDesde)} ${cod}`;
  const semBom = m[cod].fontes.filter((f) => f.ads && ['buy', 'sell'].some((l) => !f.ads[l].length)).map((f) => f.exchange.toUpperCase());
  const aviso = semBom.length ? `\n⚠️ Sem anúncio bom em ${semBom.join(' e ')}` : '';
  const blocos = partes(`<i>Só entra anúncio ${regra}.</i>\n${m[cod].fontes.map(fonte).join('\n')}`);
  return blocos.map((b, i) => `${i ? '' : `💵 <b>USDT em ${cod}: ${n(m[cod].mid)}</b>${aviso}\n`}${recolhido(`Anúncios em ${cod}`, [b])}`);
}

// a conta final, com os numeros de cada moeda
const conta = (m) =>
  `📋 <b>Como sai o câmbio</b>\n${n(m.BOB.mid)} ÷ ${n(m.BRL.mid)} = <b>${n(m.mid)}</b> (mercado)\n` +
  `Bs ➜ R$: + ${n(m.margin, 3)} = <b>${n(m.BOB_BRL)}</b>\nR$ ➜ Bs: - ${n(m.margin, 3)} = <b>${n(m.BRL_BOB)}</b>`;

// corta entre as linhas
function partes(texto, max = 3300) {
  const out = [''];
  for (const l of texto.split('\n')) {
    if (out[out.length - 1].length + l.length + 1 > max) out.push('');
    out[out.length - 1] += `${l}\n`;
  }
  return out.map((t) => t.trim()).filter(Boolean);
}

// telegram aceita 4096 por mensagem: junta os blocos enquanto couber
function relatorio(m, limites) {
  const out = [];
  for (const b of [conta(m), ...moeda(m, 'BOB', limites), ...moeda(m, 'BRL', limites)]) {
    if (out.length && out[out.length - 1].length + b.length < 3900) out[out.length - 1] += `\n\n${b}`;
    else out.push(b);
  }
  return out;
}

module.exports = { relatorio };
