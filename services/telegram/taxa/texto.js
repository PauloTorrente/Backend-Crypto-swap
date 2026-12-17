// textos do cambio em uso e do porque da mudanca
const { escapeHtml: esc } = require('../format');

const n = (v, d = 4) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const LADOS = { buy: 'quem vende USDT', sell: 'quem compra USDT' };

const par = (t) => `BOB → BRL: divide por <b>${n(t.BOB_BRL)}</b>\nBRL → BOB: multiplica por <b>${n(t.BRL_BOB)}</b>`;

// abaixo/acima do meio do mercado o cambio da prejuizo
function prejuizo(t, mid) {
  const ruim = [];
  if (t.BOB_BRL < mid) ruim.push('BOB → BRL');
  if (t.BRL_BOB > mid) ruim.push('BRL → BOB');
  return ruim.length ? `\n⚠️ <b>Prejuízo em ${ruim.join(' e ')}</b>: o mercado sem comissão está em ${n(mid)}.` : '';
}

function usoTexto(uso, m) {
  if (!uso) return '📌 <b>Em uso:</b> ninguém escolheu ainda, o bot segue o mercado.';
  return `📌 <b>Em uso</b> (definido por ${esc(uso.por)})\n${par(uso)}${prejuizo(uso, m.mid)}`;
}

const mercadoTexto = (m) => `🏦 <b>Mercado agora</b> (${n(m.mid)} com comissão de ${n(m.margin, 3)})\n${par(m)}`;

// o que mudou nos anuncios de uma corretora
function mudouAds(antes = [], agora = []) {
  const velho = new Map(antes.map((a) => [a.id, a]));
  const ids = new Set(agora.map((a) => a.id));
  const novos = agora.filter((a) => !velho.has(a.id)).length;
  const sairam = antes.filter((a) => !ids.has(a.id)).length;
  const preco = agora.filter((a) => velho.has(a.id) && velho.get(a.id).price !== a.price).length;
  const out = [];
  if (novos) out.push(`${novos} ${novos > 1 ? 'entraram' : 'entrou'}`);
  if (sairam) out.push(`${sairam} ${sairam > 1 ? 'saíram' : 'saiu'}`);
  if (preco) out.push(`${preco} ${preco > 1 ? 'mudaram' : 'mudou'} de preço`);
  return out.length ? ` (anúncios: ${out.join(', ')})` : '';
}

function porFonte(a, b) {
  const out = [];
  const nomes = new Set([...a.fontes, ...b.fontes].map((f) => f.exchange));
  for (const nome of nomes) {
    const x = a.fontes.find((f) => f.exchange === nome);
    const y = b.fontes.find((f) => f.exchange === nome);
    if (!y) { out.push(`   ▫️ ${nome} parou de responder`); continue; }
    if (!x) { out.push(`   ▫️ ${nome} voltou a responder`); continue; }
    for (const l of ['buy', 'sell']) {
      if (Math.abs(x[l] - y[l]) < 0.00005) continue;
      out.push(`   ▫️ ${nome}, ${LADOS[l]}: ${n(x[l])} → ${n(y[l])}${mudouAds(x.ads && x.ads[l], y.ads && y.ads[l])}`);
    }
  }
  return out;
}

// qual corretora mexeu e o que mudou nos anuncios
function porque(a, b) {
  const bloco = (m) => { const l = porFonte(a[m], b[m]); return l.length ? [`• USDT em ${m}`, ...l] : []; };
  const linhas = [...bloco('BOB'), ...bloco('BRL')];
  return linhas.length ? `\n\n🔎 <b>Quem mexeu</b>\n${linhas.join('\n')}` : '';
}

const PERGUNTA = '❓ <b>Você quer mudar o valor do câmbio?</b>';
const situacao = (m, uso) => `${usoTexto(uso, m)}\n\n${mercadoTexto(m)}`;

// texto pronto pro cliente no whatsapp, sem falar de comissao nem de mercado
function cliente(x) {
  const v = (y) => Number(y).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  const hora = new Date().toLocaleString('pt-BR', { timeZone: 'America/La_Paz', dateStyle: 'short', timeStyle: 'short' });
  return `*Don Juan Finance*\nCambio: ${hora} (Bolivia)\n\n🇧🇷➡️🇧🇴 1 real = ${v(x.BRL_BOB)} bolivianos\n🇧🇴➡️🇧🇷 ${v(x.BOB_BRL)} bolivianos = 1 real\n\n` +
    `R$ 100 ➡️ Bs ${n(100 * x.BRL_BOB, 2)}\nBs 100 ➡️ R$ ${n(100 / x.BOB_BRL, 2)}`;
}

module.exports = { n, par, prejuizo, usoTexto, mercadoTexto, porque, situacao, cliente, PERGUNTA, LADOS };
