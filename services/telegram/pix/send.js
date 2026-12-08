// botoes confirmar/cancelar e o envio de verdade pra gowd
const fmt = require('../format');
const gowd = require('../../gowd.service');
const totp = require('../totp');
const { PixOrder, MAX_CODE_TRIES, pendingCode, canSend, expired, registerCambio, friendlyError } = require('./orders');

const editCard = (api, chatId, messageId, text) =>
  api('editMessageText', { chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML' });

async function handlePixCallback({ cb, isSubscriber, api, broadcast }) {
  const chatId = String(cb.message.chat.id);
  const from = cb.from || {};
  const name = from.username ? `@${from.username}` : from.first_name || chatId;
  const [, action, id] = String(cb.data).split(':');
  const answer = (text) => api('answerCallbackQuery', { callback_query_id: cb.id, text, show_alert: true });
  const edit = (text) => editCard(api, chatId, cb.message.message_id, text);

  if (!isSubscriber || !canSend(chatId)) return answer('Sem permissão.');
  const order = await PixOrder.findByPk(id);
  if (!order || order.chat_id !== chatId) return answer('Pedido não encontrado.');

  if (action === 'no') {
    const p = pendingCode.get(chatId);
    if (p && p.orderId === id) pendingCode.delete(chatId);
    const [n] = await PixOrder.update({ status: 'CANCELED' }, { where: { id, status: 'AWAITING' } });
    if (!n) return answer('Este pedido já foi processado.');
    await answer('Pix cancelado.');
    return edit(fmt.pixResult(order, 'CANCELED'));
  }

  if (expired(order)) {
    await PixOrder.update({ status: 'EXPIRED' }, { where: { id, status: 'AWAITING' } });
    await answer('Confirmação expirada. Faça o /pix de novo.');
    return edit(fmt.pixResult(order, 'EXPIRED'));
  }
  if (order.status !== 'AWAITING') return answer('Este pedido já foi processado.');

  // se tiver authenticator configurado pede o codigo antes de mandar
  if (totp.enabled()) {
    if (!totp.secretFor(chatId)) return answer('Este chat não tem Google Authenticator configurado para enviar Pix.');
    pendingCode.set(chatId, { orderId: id, tries: 0, cardId: cb.message.message_id, name });
    await answer('Manda o código do Google Authenticator.');
    return api('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text:
        `🔐 Manda o <b>código do Google Authenticator</b> para enviar ${fmt.escapeHtml(fmt.money(order.amount))}.\n` +
        `<i>${MAX_CODE_TRIES} tentativas. /cancelar para desistir.</i>`,
    });
  }
  return sendOrder({ order, chatId, cardId: cb.message.message_id, name, api, broadcast, answer });
}

// aqui manda o pix de verdade
async function sendOrder({ order, chatId, cardId, name, api, broadcast, answer = async () => {} }) {
  const { id } = order;
  const edit = (text) => editCard(api, chatId, cardId, text);
  // so passa se ainda tiver AWAITING, evita mandar 2x
  const [n] = await PixOrder.update({ status: 'SENDING' }, { where: { id, status: 'AWAITING' } });
  if (!n) return answer('Este pedido já foi processado.');
  await answer('Enviando Pix...');
  await edit(fmt.pixResult(order, 'SENDING'));

  try {
    const r = await gowd.createPixPayout({
      code: order.id,
      key: order.pix_key,
      keyType: order.key_type,
      qrcodeData: order.qrcode_data,
      amount: order.amount,
      description: order.description,
    });
    const failed = ['ERROR', 'CANCELED', 'EXPIRED'].includes(r.status);
    await order.update({
      status: failed ? 'FAILED' : 'SENT',
      gowd_id: r.id,
      gowd_status: r.status,
      error: r.errorMessage || null,
    });
    await edit(fmt.pixResult(order, failed ? 'FAILED' : 'SENT', r));
    console.log(`💸 Pix bot: ${order.id} ${order.amount} -> ${order.pix_key} status=${r.status} por ${name}`);
    if (!failed && order.bob_amount) await registerCambio(order, edit, r);
    if (!failed) {
      const nota = require('../nota'); // aqui dentro pra nao dar require circular
      if (nota.configured()) {
        await api('sendMessage', { chat_id: chatId, text: '🧾 Emitir nota fiscal deste Pix?', reply_markup: nota.offerButton(order.id) });
      }
      await broadcast(
        `🔔 <b>Pix solicitado pelo bot</b> por ${fmt.escapeHtml(name)}: ` +
          `${fmt.escapeHtml(fmt.money(order.amount))} para <code>${fmt.escapeHtml(order.pix_key)}</code>`
      );
    }
  } catch (err) {
    console.error('❌ Pix bot falhou:', err.message);
    await order.update({ status: 'FAILED', error: err.message });
    await edit(fmt.pixResult(order, 'FAILED', { errorMessage: friendlyError(err) }));
  }
}

module.exports = { editCard, handlePixCallback, sendOrder };
