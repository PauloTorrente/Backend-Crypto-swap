// codigo do google authenticator antes de mandar o pix
const fmt = require('../format');
const totp = require('../totp');
const { PixOrder, MAX_CODE_TRIES, pendingCode, expired } = require('./orders');
const { editCard, sendOrder } = require('./send');

const awaitingCode = (chatId) => pendingCode.has(String(chatId));

// acabou a espera do codigo: tira o pedido do codigo e os avisos de erro
function limpar(p, chatId, api) {
  for (const id of p.msgs) api('deleteMessage', { chat_id: chatId, message_id: id }).catch((err) => console.error('⚠️ Telegram no código:', err.message));
}

// confere o codigo que a pessoa mandou, 3 erros cancela
async function handleCode({ chatId, text, messageId, api, broadcast }) {
  chatId = String(chatId);
  const p = pendingCode.get(chatId);
  if (!p) return false;
  const say = async (t) => {
    const res = await api('sendMessage', { chat_id: chatId, text: t, parse_mode: 'HTML' });
    try { p.msgs.push((await res.json()).result.message_id); } catch { /* sem id, so nao apaga depois */ }
  };
  const code = String(text || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(code)) {
    await say('🔐 Manda só os <b>6 dígitos</b> do Google Authenticator, ou /cancelar.');
    return true;
  }
  const calmo = (x) => x.catch((err) => console.error('⚠️ Telegram no código:', err.message)); // o pix nao espera o telegram
  calmo(api('deleteMessage', { chat_id: chatId, message_id: messageId })); // apaga o codigo do chat

  const order = await PixOrder.findByPk(p.orderId);
  if (!order || order.status !== 'AWAITING') {
    pendingCode.delete(chatId);
    await say('Este pedido já foi processado.');
    return true;
  }
  if (expired(order)) {
    pendingCode.delete(chatId);
    await PixOrder.update({ status: 'EXPIRED' }, { where: { id: order.id, status: 'AWAITING' } });
    await editCard(api, chatId, p.cardId, fmt.pixResult(order, 'EXPIRED'));
    limpar(p, chatId, api);
    await say('⌛ Confirmação expirada. Faça o /pix de novo.');
    return true;
  }
  if (!totp.verify(chatId, code)) {
    p.tries += 1;
    console.warn(`⚠️ Código Authenticator errado (${p.tries}/${MAX_CODE_TRIES}) no Pix ${order.id} por ${p.name}`);
    if (p.tries < MAX_CODE_TRIES) {
      await say(`❌ Código errado (${p.tries}/${MAX_CODE_TRIES}). Manda de novo.`);
      return true;
    }
    pendingCode.delete(chatId);
    await PixOrder.update(
      { status: 'CANCELED', error: 'código do Authenticator errado' },
      { where: { id: order.id, status: 'AWAITING' } }
    );
    await editCard(api, chatId, p.cardId, fmt.pixResult(order, 'CANCELED'));
    limpar(p, chatId, api);
    await say('⛔ Código errado 3 vezes: Pix <b>cancelado</b>.');
    await broadcast(
      `🚨 <b>Pix bloqueado: código do Google Authenticator errado ${MAX_CODE_TRIES}x</b>\n` +
        `Usuário: ${fmt.escapeHtml(p.name)} · Chat: <code>${fmt.escapeHtml(chatId)}</code>\n` +
        `Valor: ${fmt.escapeHtml(fmt.money(order.amount))} para <code>${fmt.escapeHtml(order.pix_key)}</code>`
    );
    return true;
  }
  pendingCode.delete(chatId);
  limpar(p, chatId, api); // fica so o cartao, que ja mostra o envio
  await sendOrder({ order, chatId, cardId: p.cardId, name: p.name, api, broadcast });
  return true;
}

// se mandar outro comando no meio cancela o pix
async function cancelPendingCode(chatId, api) {
  chatId = String(chatId);
  const p = pendingCode.get(chatId);
  if (!p) return false;
  pendingCode.delete(chatId);
  limpar(p, chatId, api);
  const order = await PixOrder.findByPk(p.orderId);
  const [n] = await PixOrder.update({ status: 'CANCELED' }, { where: { id: p.orderId, status: 'AWAITING' } });
  if (n && order) await editCard(api, chatId, p.cardId, fmt.pixResult(order, 'CANCELED'));
  return true;
}

module.exports = { awaitingCode, handleCode, cancelPendingCode };
