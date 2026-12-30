// guarda em que passo cada chat ta e ajuda a mandar pergunta com botao
const crypto = require('crypto');
const fmt = require('../format');
const faxina = require('./faxina');

const TTL_MS = 15 * 60000;

const sessions = new Map(); // guarda em que passo cada chat ta

function begin(chatId, kind, step, data = {}) {
  const s = { kind, step, data, nonce: crypto.randomBytes(3).toString('hex'), at: Date.now() };
  sessions.set(String(chatId), s);
  faxina.zerar(chatId);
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

async function ask(ctx, text, keyboard) {
  const s = current(ctx.chatId);
  const res = await ctx.api('sendMessage', {
    chat_id: ctx.chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(keyboard && { reply_markup: { inline_keyboard: keyboard } }),
  });
  await faxina.anotar(s, ctx, res, Boolean(keyboard));
  return res;
}

const esc = fmt.escapeHtml;

// nome que vai no comprovante: precisa de nome e sobrenome, e avulso nao vale
const nomeValido = (nome) => /\p{L}{2,}.*\s\p{L}/u.test(nome) && !/^avulso\b/i.test(nome);

module.exports = { begin, current, end, active, btn, cancelRow, ask, esc, nomeValido };
