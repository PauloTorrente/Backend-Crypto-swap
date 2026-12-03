// atalho antigo: /pix CHAVE VALOR ou copia e cola direto
const fmt = require('../format');
const gowd = require('../../gowd.service');
const brcode = require('../../pix.brcode');
const { parseAmount, parseKey } = require('./parse');
const { PixOrder, MAX_VALUE, DAILY_LIMIT, CONFIRM_MS, canSend, ensureSchema, sentToday } = require('./orders');

// copia e cola do atalho antigo /pix CODIGO
async function fromCopiaECola({ code, rest }, chatId, sendTo) {
  const q = brcode.parse(code);
  if (!q.valid) return sendTo(chatId, `❌ Pix copia e cola inválido: ${q.error}.`), null;
  const typed = rest ? parseAmount(rest.split(/\s+/)[0]) : NaN;
  let amount = q.amount;
  if (amount > 0) {
    if (typed > 0 && Math.abs(typed - amount) > 0.001) {
      return sendTo(chatId, `❌ O código já define o valor de ${fmt.money(amount)}. Não informe outro valor.`), null;
    }
  } else if (typed > 0) {
    amount = typed;
  } else {
    const why = q.dynamic
      ? 'É um Pix <b>dinâmico</b>: o valor fica no sistema de quem cobra.'
      : 'Esse código <b>não tem valor</b> definido.';
    return sendTo(chatId, `${why}\nInforme o valor depois do código:\n<code>/pix CÓDIGO 150,00</code>`), null;
  }
  return {
    pix_key: q.key || (q.url ? q.url.slice(0, 250) : 'copia e cola'),
    key_type: 'QRCODE',
    qrcode_data: code,
    receiver_name: q.name,
    receiver_city: q.city,
    amount: Math.round(amount * 100) / 100,
    description: (q.dynamic ? 'Pix copia e cola (dinamico)' : 'Pix copia e cola') + (q.txid ? ` ${q.txid}` : ''),
  };
}

const USAGE =
  '💸 <b>Enviar Pix</b>\n\n<code>/pix CHAVE VALOR [descrição]</code>\n' +
  'ou <code>/pix PIX_COPIA_E_COLA</code>\n\n' +
  'Exemplos:\n<code>/pix 90084148802 150,00</code>\n<code>/pix fulano@email.com 1.500,00 aluguel</code>\n' +
  '<code>/pix +5511999998888 50</code>';

async function handlePixCommand({ chatId, name, text, api, sendTo }) {
  if (!canSend(chatId)) return sendTo(chatId, '⛔ Você não tem permissão para enviar Pix pelo bot.');
  if (!gowd.configured()) return sendTo(chatId, '⚠️ Envio de Pix não configurado no servidor (credenciais GOWD).');

  await ensureSchema();
  let fields;
  const qr = brcode.extract(text);
  if (qr) {
    const r = await fromCopiaECola(qr, chatId, sendTo);
    if (!r) return;
    fields = r;
  } else {
    const [, rawKey, rawAmount, ...descParts] = text.split(/\s+/);
    if (!rawKey || !rawAmount) return sendTo(chatId, USAGE);
    const key = parseKey(rawKey);
    if (!key) return sendTo(chatId, '❌ Chave Pix inválida.\n\n' + USAGE);
    const value = parseAmount(rawAmount);
    if (!(value > 0)) return sendTo(chatId, '❌ Valor inválido.\n\n' + USAGE);
    fields = {
      pix_key: key.key,
      key_type: key.type,
      amount: value,
      description: descParts.join(' ').slice(0, 140) || 'Pix via bot',
    };
  }
  const { amount } = fields;
  if (amount > MAX_VALUE) {
    return sendTo(chatId, `⛔ Valor acima do limite por Pix do bot (${fmt.money(MAX_VALUE)}). Use o painel da GOWD.`);
  }
  const today = await sentToday();
  if (today + amount > DAILY_LIMIT) {
    return sendTo(
      chatId,
      `⛔ Limite diário do bot atingido: já enviado hoje ${fmt.money(today)} de ${fmt.money(DAILY_LIMIT)}.`
    );
  }

  const order = await PixOrder.create({ chat_id: String(chatId), requested_by: name, ...fields });

  const res = await api('sendMessage', {
    chat_id: chatId,
    text: fmt.pixConfirm(order, CONFIRM_MS / 60000),
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [[
        { text: '✅ Confirmar envio', callback_data: `pix:ok:${order.id}` },
        { text: '❌ Cancelar', callback_data: `pix:no:${order.id}` },
      ]],
    },
  });
  try {
    const body = await res.json();
    if (body && body.result) await order.update({ message_id: body.result.message_id });
  } catch { /* sem message_id: só não dá para editar a mensagem depois */ }
}

module.exports = { handlePixCommand };
