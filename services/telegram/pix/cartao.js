// cartao do pix: ate 200 usdt sai direto (sem confirmar e sem codigo), acima disso com os botoes
const { sendOrder } = require('./send');
const faixa = require('../../zap/faixa');

async function cartaoPix({ order, chatId, name, api, text }) {
  const direto = await faixa.pequeno(order.amount);
  const botoes = { inline_keyboard: [[{ text: '✅ Confirmar envio', callback_data: `pix:ok:${order.id}` }, { text: '❌ Cancelar', callback_data: `pix:no:${order.id}` }]] };
  const res = await api('sendMessage', {
    chat_id: chatId,
    text: direto ? `${text}\n\n⚡ Até ${faixa.AUTO()} USDT: enviando direto.` : text,
    parse_mode: 'HTML',
    ...(direto ? {} : { reply_markup: botoes }),
  });
  let cardId = null;
  try { cardId = (await res.json()).result.message_id; await order.update({ message_id: cardId }); } catch { /* sem message_id */ }
  if (direto) await sendOrder({ order, chatId: String(chatId), cardId, name, api, broadcast: require('../bot').broadcast });
  return order;
}

module.exports = { cartaoPix };
