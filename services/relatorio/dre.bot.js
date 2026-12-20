// 4o botao do /relatorio: DRE do periodo no molde do excel do contador, tudo convertido pra USDT
const { coletar } = require('./coleta');
const { gerar, periodo } = require('./montar');
const { gerarDre, titulo } = require('./dre');
const { line, top, mid, bottom, wrapPre } = require('../telegram/format/base');
const { sendDocument } = require('../telegram/bot');

const num = (v) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const par = (a, b) => line(`${a} ${'.'.repeat(Math.max(1, 26 - a.length - b.length))} ${b}`, 'left');

const escolher = (ctx) => ctx.sendTo(ctx.chatId, '₮ <b>DRE em USDT</b>\nQual período?', {
  inline_keyboard: [[
    { text: '📅 Dia', callback_data: 'rl:du:dia' },
    { text: '🗓️ Semana', callback_data: 'rl:du:semana' },
    { text: '📆 Mês', callback_data: 'rl:du:mes' },
  ]],
});

function cartao(tipo, p, ops) {
  const receita = ops.reduce((s, o) => s + o.usdtIn * o.cotacao, 0);
  const custo = ops.reduce((s, o) => s - o.usdtOut * o.cotacao, 0);
  const usdtIn = ops.reduce((s, o) => s + o.usdtIn, 0);
  const usdtOut = ops.reduce((s, o) => s - o.usdtOut, 0);
  return [
    top(), line('₮  DRE EM USDT  ₮'), line(titulo(tipo, p)), mid(),
    par('Operações', String(ops.length)),
    par('USDT recebido', num(usdtIn)), par('USDT entregue', num(usdtOut)), par('Saldo USDT', num(usdtIn - usdtOut)), mid(),
    par('Receita R$', num(receita)), par('(-) Custo R$', num(custo)), par('(=) Lucro R$', num(receita - custo)),
    par('Margem', receita ? `${num(((receita - custo) / receita) * 100)}%` : '-'), bottom(),
  ].join('\n');
}

async function enviar(ctx, tipo) {
  if (!['dia', 'semana', 'mes'].includes(tipo)) return null;
  try {
    const p = periodo(tipo);
    await coletar(p.desde);
    const g = await gerar(tipo, { xlsx: false });
    const cambios = g.vazio ? [] : g.result.cambios;
    const { arquivo, ops } = await gerarDre(tipo, p, cambios);
    await ctx.sendTo(ctx.chatId, wrapPre('₮ <b>DRE em USDT</b>', cartao(tipo, p, ops), `${g.vazio ? 0 : g.result.pendientes.length} lançamentos sem par ficam fora (veja no /relatorio).`));
    const nome = `DRE ${p.desde === p.hasta ? p.desde : `${p.desde} a ${p.hasta}`} intermediacao USDT.xlsx`;
    await sendDocument(ctx.chatId, arquivo, nome, '📎 DRE · Por dia · Operações em BRL');
  } catch (err) {
    console.error('⚠️ DRE em USDT:', err);
    return ctx.sendTo(ctx.chatId, `❌ Não consegui montar o DRE.\n<i>${String(err.message).slice(0, 200)}</i>`);
  }
  return null;
}

module.exports = { escolher, enviar, cartao };
