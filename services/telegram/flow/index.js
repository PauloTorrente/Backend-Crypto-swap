// conversas passo a passo (/pix e /kyc), recebe texto, foto e clique
const kyc = require('../kyc.client');
const { current, end, active, cancelRow, ask, esc } = require('./session');
const faxina = require('./faxina');
const { startPix, pixText, pixButton } = require('./pix');
const { startKyc, guessType, kycPhoto, kycButton, kycTyped } = require('./kyc');
const { kycEdit, isoDate } = require('./kyc.review');
const { maskedCpfMatches } = require('./pix.check');
const nota = () => require('../nota'); // tarde pra nao dar require circular
const cobro = () => require('../cobro');
const taxa = () => require('../taxa');
const zap = () => require('../zap');
const comprovante = () => require('../comprovante');
const pagarbob = () => require('../pagarbob');

const friendly = (err) =>
  err instanceof kyc.KycError ? err.message : 'Erro inesperado: ' + String(err.message || err).slice(0, 150);

// manda pro dono da conversa
async function responder(ctx, s, msg, text) {
  const hasFile = Boolean(msg.photo || msg.document);
  if (s.kind === 'kyc') {
    if (hasFile) await kycPhoto(ctx, s, msg, text);
    else if (s.step === 'review') await kycEdit(ctx, s, text);
    else if (['front', 'back'].includes(s.step) && text) await kycTyped(ctx, s, text);
    else if (['front', 'back'].includes(s.step)) await ask(ctx, 'Manda a <b>foto</b> do documento.', [cancelRow(s)]);
    else await ask(ctx, 'Use os botões acima, ou /cancelar.');
  } else if (s.kind === 'comprovante') {
    if (hasFile) await comprovante().compFile(ctx, s, msg);
    else if (text) await comprovante().compText(ctx, s, text);
    else await ask(ctx, 'Manda a planilha, ou use os botões.');
  } else if (s.kind === 'pagarbob') {
    if (hasFile) await pagarbob().foto(ctx, s, msg);
    else if (text) await pagarbob().valor(ctx, s, text);
  } else if (s.kind === 'nota' && text) {
    await nota().notaText(ctx, s, text);
  } else if (s.kind === 'cobro' && text) {
    await cobro().cobroText(ctx, s, text);
  } else if (s.kind === 'taxa' && text) {
    await taxa().taxaText(ctx, s, text);
  } else if (s.kind === 'credito') {
    if (text) await require('../../zap/credito').codigo(ctx, s, text);
  } else if (s.kind === 'zap' && text) {
    await zap().zapText(ctx, s, text);
  } else if (hasFile && s.kind === 'pix') {
    await require('./pix.qr').foto(ctx, s, msg);
  } else if (text) {
    await pixText(ctx, s, text);
  }
}

// trata texto/foto quando o chat ta no meio de uma conversa
async function handleMessage(ctx, msg, text) {
  const s = current(ctx.chatId);
  if (!s) return false;
  // a foto do documento e a planilha ficam no chat; a do qr ja foi guardada no pedido
  const some = !(msg.photo || msg.document) || s.kind === 'pagarbob';
  try {
    await faxina.passo(ctx, some ? msg.message_id : null, () => responder(ctx, s, msg, text));
  } catch (err) {
    console.error(`⚠️ Conversa ${s.kind}/${s.step}:`, err.message);
    await ask(ctx, `❌ ${esc(friendly(err))}\nTente de novo, ou /cancelar.`);
  }
  return true;
}

async function clicar(ctx, s, action, arg) {
  if (action === 'x') {
    end(ctx.chatId);
    return ctx.sendTo(ctx.chatId, '🚫 Cancelado.');
  }
  if (s.kind === 'pix') return pixButton(ctx, s, action, arg);
  if (s.kind === 'comprovante') return comprovante().compButton(ctx, s, action, arg);
  if (s.kind === 'nota') return nota().notaButton(ctx, s, action, arg);
  if (s.kind === 'pagarbob') return pagarbob().botao(ctx, s, action, arg);
  if (s.kind === 'cobro') return cobro().cobroButton(ctx, s, action);
  if (s.kind === 'taxa') return taxa().taxaButton(ctx, s, action);
  return kycButton(ctx, s, action, arg);
}

// clique nos botoes, o callback vem tipo f:nonce:acao:arg
async function handleCallback(ctx, cb) {
  const [, nonce, action, arg = ''] = String(cb.data).split(':');
  const s = current(ctx.chatId);
  const answer = (text) => ctx.api('answerCallbackQuery', { callback_query_id: cb.id, ...(text && { text }) });
  if (!s || s.nonce !== nonce) return answer('Essa conversa expirou. Comece de novo.');
  // 2 toques rapidos chegam juntos, antes dos botoes sumirem: so o primeiro vale
  s.clicados = s.clicados || new Set();
  if (s.clicados.has(cb.message.message_id)) return answer();
  s.clicados.add(cb.message.message_id);
  await answer();
  // tira os botoes pra ninguem clicar 2x
  await ctx.api('editMessageReplyMarkup', {
    chat_id: ctx.chatId,
    message_id: cb.message.message_id,
    reply_markup: { inline_keyboard: [] },
  });
  try {
    return await faxina.passo(ctx, null, () => clicar(ctx, s, action, arg));
  } catch (err) {
    console.error(`⚠️ Conversa ${s.kind}/${s.step}:`, err.message);
    return ask(ctx, `❌ ${esc(friendly(err))}\nTente de novo, ou /cancelar.`);
  }
}

module.exports = { startPix, startKyc, handleMessage, handleCallback, active, end, limpar: faxina.limpar, maskedCpfMatches, isoDate, guessType };
