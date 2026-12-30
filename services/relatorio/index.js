// /relatorio: dia, semana (desde domingo) ou mes, com excel da conciliacao e cartao ascii; revisao a cada 10 min so no log
const { coletar, iso, local, DIA_MS } = require('./coleta');
const { gerar, periodo } = require('./montar');
const { mensagem, legenda } = require('./arte');
const painel = require('../telegram/painel');
const { sendDocument } = require('../telegram/bot');

const REVISAO_MS = Number(process.env.RELATORIO_REVISAO_MS || 600000);
const NOME_ARQ = { dia: 'dia', semana: 'semana', mes: 'mes' };

const botoes = {
  inline_keyboard: [[
    { text: '📅 Dia', callback_data: 'rl:dia' },
    { text: '🗓️ Semana', callback_data: 'rl:semana' },
    { text: '📆 Mês', callback_data: 'rl:mes' },
  ], [
    { text: '₮ DRE em USDT', callback_data: 'rl:dre' },
  ]],
};

const comando = (ctx) => ctx.sendTo(ctx.chatId, '📊 <b>Relatório de lucro</b>\nQual período?', botoes);

// clique: atualiza os lancamentos do periodo, concilia e manda arte + excel
async function handleCallback(ctx, cb) {
  const tipo = String(cb.data).split(':')[1];
  await ctx.api('answerCallbackQuery', { callback_query_id: cb.id, text: 'Montando o relatório…' });
  if (tipo === 'dre') return require('./dre.bot').escolher(ctx);
  if (tipo === 'du') return require('./dre.bot').enviar(ctx, String(cb.data).split(':')[2]);
  if (!NOME_ARQ[tipo]) return null;
  try {
    const p = periodo(tipo);
    const col = await coletar(p.desde);
    console.log(`📊 /relatorio ${tipo} por ${ctx.name}: coleta ${JSON.stringify(col)}`);
    const g = await gerar(tipo);
    if (g.vazio) return await ctx.sendTo(ctx.chatId, mensagem(g));
    await painel.mandar(ctx.chatId, (telas) => telas.relatorio(g), { texto: mensagem(g), legenda: legenda(g), nome: 'relatorio.png' });
    if (g.arquivo) {
      const nome = `Relatorio de lucro - ${NOME_ARQ[tipo]} ${p.desde === p.hasta ? p.desde : `${p.desde} a ${p.hasta}`}.xlsx`;
      await sendDocument(ctx.chatId, g.arquivo, nome);
    }
  } catch (err) {
    console.error('⚠️ /relatorio:', err);
    return ctx.sendTo(ctx.chatId, `❌ Não consegui montar o relatório.\n<i>${String(err.message).slice(0, 200)}</i>`);
  }
  return null;
}

// revisao silenciosa: guarda os lancamentos novos e concilia o dia, tudo so no console do render
let primeira = true;
async function revisar() {
  const hoje = local(Date.now());
  // na primeira rodada depois do deploy busca o mes inteiro, depois so ontem e hoje
  const desde = primeira ? iso(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), 1)) : iso(+hoje - DIA_MS);
  const col = await coletar(desde);
  primeira = false;
  const g = await gerar('dia', { xlsx: false });
  const t = g.totais;
  const resumo = g.vazio ? 'sem lançamentos hoje' : `${t.cambios} câmbios, ${t.pendentes} pendentes, lucro R$ ${t.lucroBrl.toFixed(2)} (${t.lucroUsdt.toFixed(2)} USDT)`;
  console.log(`🔄 Revisão da conciliação: coleta ${JSON.stringify(col)} · hoje: ${resumo}`);
}

function agendarRevisao() {
  setTimeout(async () => {
    await revisar().catch((err) => console.error('⚠️ Revisão da conciliação:', err.message));
    agendarRevisao();
  }, primeira ? 60000 : REVISAO_MS);
}

module.exports = { comando, handleCallback, agendarRevisao, revisar, botoes };
