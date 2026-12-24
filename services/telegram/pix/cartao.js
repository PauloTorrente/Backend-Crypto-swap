// cartao do pix manual: sempre com confirmar/cancelar (o automatico do whatsapp nao passa por aqui)
async function cartaoPix({ order, chatId, api, text }) {
  const res = await api('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    reply_markup: { inline_keyboard: [[{ text: '✅ Confirmar envio', callback_data: `pix:ok:${order.id}` }, { text: '❌ Cancelar', callback_data: `pix:no:${order.id}` }]] },
  });
  try { await order.update({ message_id: (await res.json()).result.message_id }); } catch { /* sem message_id */ }
  return order;
}

module.exports = { cartaoPix };
