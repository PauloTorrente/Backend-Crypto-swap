// botoes confirmar/cancelar e o envio de verdade pra gowd
const fmt = require('../format');
const gowd = require('../../gowd.service');
const totp = require('../totp');
const noturno = require('../noturno');
const { PixOrder, maxValue, maxLabel, MAX_CODE_TRIES, pendingCode, canSend, expired, registerCambio, sentToday, DAILY_LIMIT } = require('./orders');
const { salvar, falhou } = require('./resultado');
const { acompanhar } = require('../../andamento');
const { mascarar } = require('./chave');

// sem messageId (pix automatico) quem mostra e o cartao do pedido
const editCard = async (api, chatId, messageId, text) =>
  (messageId ? api('editMessageText', { chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML' }) : null);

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

  // pix manual sempre pede o authenticator (o automatico do whatsapp nao passa por aqui)
  if (!totp.secretFor(chatId)) return answer('Este chat não tem Google Authenticator configurado para enviar Pix.'); // sem authenticator nao sai pix na mao
  const min = totp.travado(chatId);
  if (min) return answer(`Muitos códigos errados. Espere ${min} min.`);
  const espera = { orderId: id, tries: 0, cardId: cb.message.message_id, name, msgs: [] };
  pendingCode.set(chatId, espera);
  gowd.aquecer();
  await answer('Manda o código do Google Authenticator.');
  const res = await api('sendMessage', {
    chat_id: chatId,
    parse_mode: 'HTML',
    text:
      `🔐 Manda o <b>código do Google Authenticator</b> para enviar ${fmt.escapeHtml(fmt.money(order.amount))}.\n` +
      `<i>${MAX_CODE_TRIES} tentativas. /cancelar para desistir.</i>`,
  });
  try { espera.msgs.push((await res.json()).result.message_id); } catch { /* sem id, so nao apaga depois */ }
  return res;
}

// limite de consulta de chave do banco central (dict): espera e tenta de novo
const DICT_LIMIT = /lookup limit|limit was reached/i;
const waitSecs = (m) => Math.min(30, Number((String(m).match(/in (\d+) seconds?/i) || [])[1] || 10) + 1);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function payout(order, edit, tries = 3) {
  for (let i = 1; ; i++) {
    let r = null;
    let err = null;
    try {
      r = await gowd.createPixPayout({
        code: i === 1 ? order.id : `${order.id}-${i}`, // a falha anterior nao moveu dinheiro, codigo novo pra gowd nao devolver o erro antigo
        key: order.pix_key,
        keyType: order.key_type,
        qrcodeData: order.qrcode_data,
        amount: order.amount,
        description: order.description,
      });
    } catch (e) {
      err = e;
    }
    const msg = err ? err.message : ['ERROR', 'CANCELED', 'EXPIRED'].includes(r.status) ? r.errorMessage || '' : '';
    if (!DICT_LIMIT.test(msg) || i >= tries) {
      if (err) throw err;
      return r;
    }
    const s = waitSecs(msg);
    console.warn(`⏳ Pix bot ${order.id}: limite do DICT, tentando de novo em ${s}s (${i + 1}/${tries})`);
    await edit(fmt.pixResult(order, 'SENDING') + `\n⏳ O Banco Central pediu pra esperar a consulta da chave. Tentando de novo em ${s}s (${i + 1}/${tries})...`);
    await sleep(s * 1000);
  }
}

// aqui manda o pix de verdade
async function enviarAgora({ order, chatId, cardId, name, api, broadcast, answer: responder = async () => {} }) {
  const { id } = order;
  // telegram fora do ar nao pode atrapalhar o pix
  const calmo = (fn) => (text) => fn(text).catch((err) => console.error('⚠️ Telegram no Pix:', err.message));
  const edit = calmo((text) => editCard(api, chatId, cardId, text));
  const answer = calmo(responder);
  // modo noturno pode ter sido ligado entre o pedido e o codigo
  await noturno.carregar();
  if (Number(order.amount) > maxValue()) {
    await PixOrder.update({ status: 'CANCELED' }, { where: { id, status: 'AWAITING' } });
    await answer('Pix cancelado: modo noturno ativo.');
    return edit(fmt.pixResult(order, 'CANCELED') + `\n⛔ Cancelado: acima do ${fmt.escapeHtml(maxLabel())}.`);
  }
  // so passa se ainda tiver AWAITING, evita mandar 2x
  const [n] = await PixOrder.update({ status: 'SENDING' }, { where: { id, status: 'AWAITING' } });
  if (!n) return answer('Este pedido já foi processado.');
  // confere o limite do dia de novo com este ja contando: outro pix pode ter saido enquanto esperava o codigo
  if ((await sentToday().catch(() => Infinity)) > DAILY_LIMIT) {
    await PixOrder.update({ status: 'CANCELED', error: 'limite diário' }, { where: { id, status: 'SENDING' } });
    await answer('Pix cancelado: limite diário.');
    return edit(fmt.pixResult(order, 'CANCELED') + `\n⛔ Cancelado: passa do limite diário de ${fmt.escapeHtml(fmt.money(DAILY_LIMIT))}.`);
  }
  const cartao = Promise.all([answer('Enviando Pix...'), edit(fmt.pixResult(order, 'SENDING'))]); // o dinheiro nao espera o telegram

  let r;
  try {
    r = await payout(order, edit);
  } catch (err) {
    await cartao;
    return falhou(order, err, edit);
  }
  // daqui pra baixo a gowd ja respondeu, nenhum erro pode virar FAILED
  const failed = ['ERROR', 'CANCELED', 'EXPIRED'].includes(r.status);
  const salvo = await salvar(order, { status: failed ? 'FAILED' : 'SENT', gowd_id: r.id, gowd_status: r.status, error: r.errorMessage || null });
  await cartao; // senao o "enviando" podia chegar depois do resultado
  await edit(fmt.pixResult(order, failed ? 'FAILED' : 'SENT', r));
  console.log(`💸 Pix bot: ${order.id} ${order.amount} -> ${mascarar(order.pix_key)} status=${r.status} por ${name}`);
  if (failed) return null;
  if (!salvo) await broadcast(`🚨 <b>O Pix ${id} SAIU mas não ficou salvo no banco.</b> Não mande de novo.`);
  if (order.bob_amount) await registerCambio(order, edit, r);
  const nota = require('../nota'); // aqui dentro pra nao dar require circular
  const auto = await require('../nota/auto').autoNota({ order, chatId, name, api }).catch((err) => console.error('⚠️ Nota automática:', err.message));
  if (!auto && cardId && nota.configured()) { // botao no proprio cartao, sem mensagem a mais
    await api('editMessageReplyMarkup', { chat_id: chatId, message_id: cardId, reply_markup: nota.offerButton(order.id) })
      .catch((err) => console.error('⚠️ Oferta de nota:', err.message));
  }
  return null; // a equipe fica sabendo pelo aviso da gowd, com o cliente e quem mandou
}

const sendOrder = (x) => acompanhar(enviarAgora(x)); // deploy no meio espera terminar

module.exports = { editCard, handlePixCallback, sendOrder };
