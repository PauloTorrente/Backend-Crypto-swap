// guarda em que passo cada chat ta e ajuda a mandar pergunta com botao
const crypto = require('crypto');
const fmt = require('../format');

const TTL_MS = 15 * 60000;

const sessions = new Map(); // guarda em que passo cada chat ta

function begin(chatId, kind, step, data = {}) {
  const s = { kind, step, data, nonce: crypto.randomBytes(3).toString('hex'), at: Date.now() };
  sessions.set(String(chatId), s);
  return s;
}

function current(chatId) {
  const s = sessions.get(String(chatId));
  if (!s) return null;
  if (Date.now() - s.at > TTL_MS) {
    sessions.delete(String(chatId));
    return null;
  }
  s.at = Date.now();
  return s;
}

const end = (chatId) => sessions.delete(String(chatId));

const active = (chatId) => Boolean(current(chatId));

const btn = (s, text, action, arg = '') => ({ text, callback_data: `f:${s.nonce}:${action}:${arg}` });

const cancelRow = (s) => [btn(s, '❌ Cancelar', 'x')];

function ask(ctx, text, keyboard) {
  return ctx.api('sendMessage', {
    chat_id: ctx.chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(keyboard && { reply_markup: { inline_keyboard: keyboard } }),
  });
}

const esc = fmt.escapeHtml;

module.exports = { begin, current, end, active, btn, cancelRow, ask, esc };
