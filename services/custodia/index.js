// /custodia: saldos de todas as contas convertidos pra USDT, com cartao ascii e excel; foto a cada 10 min sem aviso
const { custodiaAgora, ajustar, remover, MOEDAS } = require('./saldos');
const historico = require('./historico');
const { gerarExcel } = require('./planilha');
const { mensagem } = require('./arte');
const { sendDocument } = require('../telegram/bot');

const AJUDA = [
  '📦 <b>Custódia</b>',
  '<code>/custodia</code> — saldos convertidos pra USDT + Excel',
  '<code>/custodia ajustar binance 1200 usdt</code> — conta que o bot não lê (moeda: bob, brl ou usdt)',
  '<code>/custodia remover binance</code>',
].join('\n');

async function relatorio(ctx) {
  const c = await custodiaAgora();
  const [ontem, dias] = await Promise.all([historico.ontem().catch(() => null), historico.fechamentos().catch(() => [])]);
  await ctx.sendTo(ctx.chatId, mensagem(c, ontem));
  const dia = new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);
  await sendDocument(ctx.chatId, await gerarExcel(c, dias), `Custodia USDT - ${dia}.xlsx`, '📎 Custódia agora + histórico de fechamento dos dias');
  await historico.guardar(c).catch((err) => console.error('⚠️ Foto da custódia:', err.message));
}

async function comando(ctx, text) {
  const [, acao, nome, valor, moeda] = text.trim().split(/\s+/);
  try {
    if (!acao) return await relatorio(ctx);
    if (acao === 'ajustar') {
      const saldo = Number(String(valor || '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
      const m = String(moeda || '').toUpperCase();
      if (!nome || !Number.isFinite(saldo) || !MOEDAS.includes(m)) return ctx.sendTo(ctx.chatId, `❌ Não entendi.\n\n${AJUDA}`);
      await ajustar(nome.toLowerCase(), saldo, m, ctx.name);
      return ctx.sendTo(ctx.chatId, `✅ ${nome}: ${saldo.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} ${m} guardado na custódia.`);
    }
    if (acao === 'remover') {
      const ok = nome && (await remover(nome.toLowerCase(), ctx.name));
      return ctx.sendTo(ctx.chatId, ok ? `🗑️ ${nome} saiu da custódia.` : '❌ Conta manual não encontrada.');
    }
    return ctx.sendTo(ctx.chatId, AJUDA);
  } catch (err) {
    console.error('⚠️ /custodia:', err);
    return ctx.sendTo(ctx.chatId, `❌ Não consegui montar a custódia.\n<i>${String(err.message).slice(0, 200)}</i>`);
  }
}

// chamada pela revisao de 10 min do /relatorio: guarda a foto e so loga
async function foto() {
  const c = await custodiaAgora();
  const f = await historico.guardar(c);
  console.log(`📦 Custódia: ${c.total.toFixed(2)} USDT${f ? '' : ' (foto não guardada: alguma conta sem saldo)'}`);
}

module.exports = { comando, foto, relatorio };
