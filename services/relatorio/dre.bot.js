// 4o botao do /relatorio: DRE do periodo no molde do excel do contador, tudo convertido pra USDT
const { coletar } = require('./coleta');
const { gerar, periodo } = require('./montar');
const { gerarDre, titulo } = require('./dre');
const { sendDocument } = require('../telegram/bot');
const painel = require('../telegram/painel');

const num = (v) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const escolher = (ctx) => ctx.sendTo(ctx.chatId, '₮ <b>DRE em USDT</b>\nQual período?', {
  inline_keyboard: [[
    { text: '📅 Dia', callback_data: 'rl:du:dia' },
    { text: '🗓️ Semana', callback_data: 'rl:du:semana' },
    { text: '📆 Mês', callback_data: 'rl:du:mes' },
  ]],
});

function numeros(p, ops) {
  const soma = (f) => ops.reduce((s, o) => s + f(o), 0);
  return {
    p, operacoes: ops.length, receita: soma((o) => o.usdtIn * o.cotacao), custo: soma((o) => -o.usdtOut * o.cotacao),
    entrou: soma((o) => o.usdtIn), saiu: soma((o) => -o.usdtOut),
  };
}

// curta = legenda da imagem, sem o que a imagem ja mostra
function cartao(tipo, d, semPar, curta) {
  const lucro = d.receita - d.custo;
  const x = [
    `₮ <b>DRE em USDT</b> · ${titulo(tipo, d.p)}`,
    `${lucro < 0 ? '📉 Prejuízo' : '📈 Lucro'} <b>R$ ${num(Math.abs(lucro))}</b>${d.receita ? ` (${num((lucro / d.receita) * 100)}%)` : ''}`,
  ];
  if (!curta) {
    x.push(`Receita R$ ${num(d.receita)}, custo R$ ${num(d.custo)}`, `USDT: recebeu ${num(d.entrou)}, entregou ${num(d.saiu)}, saldo ${num(d.entrou - d.saiu)}`,
      `${d.operacoes} ${d.operacoes === 1 ? 'operação' : 'operações'}`);
  }
  if (semPar) x.push(`⚠️ ${semPar} sem par, fora da conta (veja no /relatorio)`);
  return x.join('\n');
}

async function enviar(ctx, tipo) {
  if (!['dia', 'semana', 'mes'].includes(tipo)) return null;
  try {
    const p = periodo(tipo);
    await coletar(p.desde);
    const g = await gerar(tipo, { xlsx: false });
    const cambios = g.vazio ? [] : g.result.cambios;
    const { arquivo, ops } = await gerarDre(tipo, p, cambios);
    const nome = `DRE ${p.desde === p.hasta ? p.desde : `${p.desde} a ${p.hasta}`} intermediacao USDT.xlsx`;
    const d = numeros(p, ops);
    const semPar = g.vazio ? 0 : g.result.pendientes.length;
    await painel.mandar(ctx.chatId, (telas) => telas.dre(d), { texto: cartao(tipo, d, semPar), legenda: cartao(tipo, d, semPar, true), nome: 'dre.png' });
    await sendDocument(ctx.chatId, arquivo, nome);
  } catch (err) {
    console.error('⚠️ DRE em USDT:', err);
    return ctx.sendTo(ctx.chatId, `❌ Não consegui montar o DRE.\n<i>${String(err.message).slice(0, 200)}</i>`);
  }
  return null;
}

module.exports = { escolher, enviar, cartao, numeros };
