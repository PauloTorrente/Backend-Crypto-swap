// /taxa, /anuncios, botoes tx: e a conversa pra escrever o cambio
const { LIMITES } = require('../../../api/exchange/exchange.p2p');
const { parseAmount } = require('../pix/parse');
const { broadcast } = require('../bot');
const painel = require('../painel');
const { begin, end, btn, cancelRow, ask, esc } = require('../flow/session');
const estado = require('./estado');
const vigia = require('./vigia');
const t = require('./texto');
const { relatorio } = require('./anuncios');

const pode = (chatId) => require('../pix/orders').canSend(chatId); // aqui dentro pra nao dar require circular
const SEM_PERMISSAO = '⛔ Sem permissão para mudar o câmbio.';
const LONGE = 0.15; // mais que 15% fora do mercado e erro de digitacao

// "2,0772" ou "2.0772" (o parseAmount arredonda em 2 casas)
const lerTaxa = (x) => (/^\d{1,3}([.,]\d{1,6})?$/.test(x.trim()) ? Number(x.trim().replace(',', '.')) : NaN);

const zap = (x) => ({ text: '📲 Mandar no WhatsApp', url: `https://wa.me/?text=${encodeURIComponent(t.cliente(x))}` });
const enviar = (ctx, text, teclado) => ctx.api('sendMessage', { chat_id: ctx.chatId, text, parse_mode: 'HTML', reply_markup: { inline_keyboard: teclado } });

async function comando(ctx) {
  const [m, uso] = [await estado.mercado(), await estado.emUso()];
  return enviar(ctx, t.situacao(m, uso), [
    [{ text: '✏️ Mudar câmbio', callback_data: 'tx:sim' }, { text: '📋 Ver anúncios', callback_data: 'tx:ads' }], [zap(uso || m)],
  ]);
}

// as duas opcoes depois do Sim; a taxa vai no botao, assim funciona mesmo depois de reiniciar
async function opcoes(ctx) {
  const x = estado.sugestao(await estado.mercado());
  return enviar(ctx, `<b>Como quer mudar?</b>\n\n💡 <b>Comissão sugerida</b> (diferença de ${t.n(estado.DIFERENCA(), 2)})\n${t.par(x)}`, [
    [{ text: '💡 Colocar comissão sugerida', callback_data: `tx:usar:${x.BOB_BRL.toFixed(4)}:${x.BRL_BOB.toFixed(4)}` }],
    [{ text: '✏️ Customizar câmbio', callback_data: 'tx:editar' }],
  ]);
}

async function anuncios(ctx) {
  for (const parte of relatorio(await estado.mercado(), LIMITES)) await ctx.sendTo(ctx.chatId, parte);
}

// "15 reais", "R$ 15", "100 bob"
async function conversao(ctx, text) {
  const x = text.match(/^(r\$|bs\.?|bob|brl)?\s*([\d.,]+)\s*(reais|real|brl|bolivianos?|bob|bs\.?)?$/i);
  const unidade = x && (x[1] || x[3]);
  const valor = x && parseAmount(x[2]);
  if (!unidade || !(valor > 0)) return false;
  const moeda = /^(r|brl)/i.test(unidade) ? 'BRL' : 'BOB';
  const taxa = await estado.valendo();
  const sai = t.n(estado.converter(valor, moeda, taxa), 2);
  await ctx.sendTo(ctx.chatId, moeda === 'BRL'
    ? `💱 Recebe <b>R$ ${t.n(valor, 2)}</b>, manda <b>Bs ${sai}</b>\n<i>${t.n(valor, 2)} × ${t.n(taxa.BRL_BOB)}</i>`
    : `💱 Recebe <b>Bs ${t.n(valor, 2)}</b>, manda <b>R$ ${sai}</b>\n<i>${t.n(valor, 2)} ÷ ${t.n(taxa.BOB_BRL)}</i>`);
  return true;
}

// grava, conta os proximos centavos a partir de agora e mostra pra todos como ficou
async function aplicar(bobBrl, brlBob, nome) {
  const novo = { BOB_BRL: bobBrl, BRL_BOB: brlBob };
  const m = await estado.mercado();
  await estado.definir(bobBrl, brlBob, nome);
  const uso = await estado.emUso();
  await estado.salvarRef({ ...m, prejuizoDe: t.prejuizo(novo, m.mid) ? uso.em : undefined }); // ja sabe do prejuizo
  await vigia.fechar();
  const texto = `✅ <b>Câmbio atualizado</b> por ${esc(nome)}\n\n${t.par(novo)}${t.prejuizo(novo, m.mid)}\n\n` +
    `R$ 100 vira <b>Bs ${t.n(estado.converter(100, 'BRL', novo), 2)}</b>\nBs 100 vira <b>R$ ${t.n(estado.converter(100, 'BOB', novo), 2)}</b>`;
  // legenda sem os exemplos: eles ja estao na imagem
  return painel.todos((telas) => telas.cambio(novo), { texto, legenda: texto.split('\n\nR$ 100')[0], teclado: { inline_keyboard: [[zap(novo)]] }, nome: 'cambio.png' });
}

async function taxaText(ctx, s, text) {
  const v = lerTaxa(text);
  const m = await estado.mercado();
  if (!(v > 0) || Math.abs(v / m.mid - 1) > LONGE) return ask(ctx, `❌ Valor inválido ou muito longe do mercado (${t.n(m.mid)}). Ex.: <code>${t.n(m.mid)}</code>`, [cancelRow(s)]);
  if (s.step === 'bobbrl') {
    s.data.bobBrl = v;
    s.step = 'brlbob';
    return ask(ctx, `Agora <b>R$ ➜ Bs</b>: multiplica por quanto?\n<i>Sugestão: ${t.n(estado.brlBobDe(v))} (${t.n(estado.DIFERENCA(), 2)} abaixo)</i>`, [cancelRow(s)]);
  }
  s.data.brlBob = v;
  const novo = { BOB_BRL: s.data.bobBrl, BRL_BOB: v };
  const ruim = t.prejuizo(novo, m.mid);
  if (!ruim) { end(ctx.chatId); return aplicar(novo.BOB_BRL, v, ctx.name); }
  s.step = 'confirma'; // so pergunta de novo se for dar prejuizo
  return ask(ctx, `<b>Vai ficar assim:</b>\n${t.par(novo)}${ruim}\n\nSalvar mesmo assim?`, [[btn(s, '✅ Salvar', 'salvar')], cancelRow(s)]);
}

async function taxaButton(ctx, s, action) {
  if (action !== 'salvar' || s.step !== 'confirma') return null;
  end(ctx.chatId);
  return aplicar(s.data.bobBrl, s.data.brlBob, ctx.name);
}

async function handleCallback(ctx, cb) {
  const [, acao, a, b] = String(cb.data).split(':');
  const answer = (text) => ctx.api('answerCallbackQuery', { callback_query_id: cb.id, text });
  const apagar = () => ctx.api('deleteMessage', { chat_id: ctx.chatId, message_id: cb.message.message_id }).catch(() => {}); // a escolha ja foi feita
  try {
    if (acao === 'ads') { await answer('Buscando os anúncios...'); return await anuncios(ctx); }
    if (!pode(ctx.chatId)) return await answer(SEM_PERMISSAO);
    if (acao === 'sim') { await answer(); return await opcoes(ctx); }
    if (acao === 'editar') {
      await answer();
      await apagar();
      const m = await estado.mercado();
      const s = begin(ctx.chatId, 'taxa', 'bobbrl');
      return await ask(ctx, `✏️ <b>Bs ➜ R$</b>: divide por quanto?\n<i>Sugestão: ${t.n(estado.sugestao(m).BOB_BRL)} (mercado: ${t.n(m.BOB_BRL)})</i>`, [cancelRow(s)]);
    }
    if (acao === 'nao') {
      await answer('Ok, nada mudou.');
      const mantido = `⏸ <b>Câmbio mantido</b> por ${esc(ctx.name)}\n${t.par(await estado.valendo())}`;
      return (await vigia.fechar(mantido)) || await broadcast(mantido); // depois de reiniciar nao tem pergunta pra trocar
    }
    if (acao !== 'usar') return await answer();
    if (vigia.mudou(Number(a), (await estado.mercado()).BOB_BRL, 0.01)) return await answer('O mercado já mudou. Use /taxa para ver o valor de agora.');
    await answer('Câmbio atualizado.');
    await apagar();
    return await aplicar(Number(a), Number(b), ctx.name);
  } catch (err) {
    console.error('⚠️ Botão do câmbio:', err.message);
    return answer('Não consegui agora. Tente de novo.');
  }
}

module.exports = { comando, anuncios, conversao, taxaText, taxaButton, handleCallback };
