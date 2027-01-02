// com um lado do cambio na mao, calcula o outro: cambio sugerido, cambio digitado ou o valor na mao
const estado = require('../taxa/estado');
const semaforo = require('../taxa/semaforo');
const premium = require('../../zap/premium');
const { parseAmount, lerTaxa } = require('../pix/parse');
const { btn, cancelRow, ask } = require('./session');

const LONGE = 0.15; // mais que 15% fora do mercado e erro de digitacao
const n = (v, d = 2) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const dinheiro = (v, moeda) => `${moeda === 'BRL' ? 'R$' : 'Bs'} ${n(v)}`;
const nome = (moeda) => (moeda === 'BRL' ? 'reais' : 'bolivianos');
const lerValor = (t) => parseAmount(String(t).trim().replace(/^(r\$|bs|bob|brl)\.?\s*/i, '').replace(/\s*(bs|bob|brl|reais|bolivianos)\.?$/i, ''));

const outra = (c) => (c.tem === 'BRL' ? 'BOB' : 'BRL');
// taxa e sempre bolivianos por real: reais multiplica, bolivianos divide
const calcular = (c, taxa) => Number((c.tem === 'BRL' ? c.valor * taxa : c.valor / taxa).toFixed(2));
const pergunta = (c) => (outra(c) === c.recebe ? `Quantos <b>${nome(c.recebe)}</b> o cliente mandou?` : `Quantos <b>${nome(outra(c))}</b> o cliente vai receber?`);

// premium tem o cambio dele, o resto usa o do /taxa; sem nenhum, a sugestao do mercado
async function sugerida(recebe, tel) {
  const m = await estado.mercado();
  const d = String(tel || '').replace(/\D/g, '');
  const vip = await premium.ler(d.length === 8 ? `591${d}` : d); // o kyc as vezes guarda sem o 591
  const uso = vip ? null : await estado.emUso();
  const t = vip ? premium.taxas(m.mid) : uso || estado.sugestao(m);
  const taxa = Number((recebe === 'BOB' ? t.BOB_BRL : t.BRL_BOB).toFixed(4));
  const lucro = recebe === 'BOB' ? taxa - m.mid : m.mid - taxa;
  return { taxa, mid: m.mid, origem: vip ? 'premium' : uso ? 'do /taxa' : 'do mercado', baixo: lucro < semaforo.MIN() - 1e-4 };
}

// c = { recebe: moeda que o cliente manda, tem: moeda do valor ja sabido, valor, tel, extra: linha de botoes }
async function abrir(ctx, s, c) {
  const x = await sugerida(c.recebe, c.tel);
  s.data.conta = { recebe: c.recebe, tem: c.tem, valor: c.valor, ...x };
  s.step = 'modo';
  const rotulo = outra(c) === c.recebe ? 'manda' : 'recebe';
  const conta = `${n(c.valor)} ${c.tem === 'BRL' ? '×' : '÷'} ${n(x.taxa, 4)}`;
  const texto = `💱 <b>${dinheiro(c.valor, c.tem)}</b>: qual câmbio?\n\n💡 Sugerido (${x.origem}): <b>${n(x.taxa, 4)}</b>\n${conta} = cliente ${rotulo} <b>${dinheiro(calcular(c, x.taxa), outra(c))}</b>` +
    `${x.baixo ? `\n🔴 Lucro baixo nesse câmbio (mercado ${n(x.mid, 4)}).` : ''}`;
  return ask(ctx, texto, [
    [btn(s, `💡 Usar ${n(x.taxa, 4)} (${dinheiro(calcular(c, x.taxa), outra(c))})`, 'csug')],
    [btn(s, '✏️ Digitar outro câmbio', 'ctaxa')],
    [btn(s, `⌨️ Digitar os ${nome(outra(c))}`, 'cmao')],
    ...(c.extra || []),
    cancelRow(s),
  ]);
}

// devolve o valor quando ja da pra seguir, senao null
async function botao(ctx, s, action) {
  const c = s.data.conta;
  if (s.step !== 'modo' || !c) return null;
  if (action === 'csug') return calcular(c, c.taxa);
  if (action === 'ctaxa') {
    s.step = 'ctaxa';
    await ask(ctx, `✏️ ${c.tem === 'BRL' ? 'Multiplica' : 'Divide'} <b>${dinheiro(c.valor, c.tem)}</b> por quanto? Ex.: <code>${n(c.taxa, 4)}</code>`, [cancelRow(s)]);
  }
  if (action === 'cmao') {
    s.step = 'cmao';
    await ask(ctx, `⌨️ ${pergunta(c)}`, [cancelRow(s)]);
  }
  return null;
}

async function texto(ctx, s, text) {
  const c = s.data.conta;
  const taxa = s.step === 'ctaxa';
  const v = taxa ? lerTaxa(text) : lerValor(text);
  const certo = v > 0 && (!taxa || Math.abs(v / c.mid - 1) <= LONGE);
  const final = certo ? (taxa ? calcular(c, v) : v) : 0;
  if (final > 0) return final;
  await ask(ctx, taxa ? `❌ Câmbio inválido ou muito longe do mercado (${n(c.mid, 4)}). Ex.: <code>${n(c.taxa, 4)}</code>` : `❌ Não entendi. ${pergunta(c)} Ex.: <code>1.250,50</code>`, [cancelRow(s)]);
  return null;
}

const PASSOS = ['ctaxa', 'cmao'];

module.exports = { abrir, botao, texto, lerValor, PASSOS };
