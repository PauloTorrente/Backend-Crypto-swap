// /start SENHA: libera o bot, 5 erros bloqueia por 30 min
const crypto = require('crypto');
const fmt = require('./format');
const { Subscriber, api, broadcast } = require('./bot');

const ACCESS_PASSWORD = process.env.BOT_ACCESS_PASSWORD || '';
const MAX_FAILS = 5;
const BLOCK_MS = 30 * 60 * 1000;
const fails = new Map(); // chat_id -> { count, blockedUntil }

// aceita /start SENHA e /start(SENHA)
function extractPassword(text) {
  let rest = text.slice('/start'.length);
  if (rest.startsWith('@')) rest = rest.includes(' ') ? rest.slice(rest.indexOf(' ')) : '';
  rest = rest.trim();
  if (rest.startsWith('(') && rest.endsWith(')')) rest = rest.slice(1, -1).trim();
  return rest;
}

function samePassword(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

async function handleStart({ chatId, name, username, text, messageId, sub, reply }) {
  await api('deleteMessage', { chat_id: chatId, message_id: messageId }); // apaga a senha do chat
  if (sub && sub.aprovado) return reply('✅ Você já está cadastrado para receber as notificações.');
  if (sub) return reply('⏳ Seu acesso está <b>aguardando aprovação</b> do administrador.');

  const f = fails.get(chatId) || { count: 0, blockedUntil: 0 };
  if (Date.now() < f.blockedUntil) {
    const mins = Math.ceil((f.blockedUntil - Date.now()) / 60000);
    return reply(`⛔ Muitas tentativas erradas. Tente de novo em ${mins} min.`);
  }

  const password = extractPassword(text);
  if (ACCESS_PASSWORD && password && samePassword(password, ACCESS_PASSWORD)) {
    fails.delete(chatId);
    // senha certa so cria o pedido, quem libera e o PC do administrador
    await Subscriber.create({ chat_id: chatId, name, username, aprovado: false });
    console.log(`🔔 Telegram: pedido de acesso de ${name} (${chatId})`);
    await reply('🔑 Senha certa. Agora o administrador precisa <b>aprovar seu acesso</b>. Você recebe uma mensagem quando for liberado.');
    // avisa quem ja esta aprovado; se a senha vazar, todo mundo fica sabendo
    return broadcast(
      `🔔 <b>Pedido de acesso ao bot</b>\nUsuário: ${fmt.escapeHtml(name)}\nChat: <code>${fmt.escapeHtml(chatId)}</code>\n` +
        '<i>Só é liberado se for aprovado no PC do administrador (npm run aprovar). Se não reconhece, troque o BOT_ACCESS_PASSWORD.</i>'
    );
  }

  f.count += 1;
  if (f.count >= MAX_FAILS) Object.assign(f, { count: 0, blockedUntil: Date.now() + BLOCK_MS });
  fails.set(chatId, f);
  console.warn(`⚠️ Telegram: senha errada no /start de ${name} (${chatId})`);
  await reply('🔒 Acesso negado. Use: <code>/start SUA_SENHA</code>');
  return broadcast(
    `⚠️ <b>Tentativa de acesso ao bot com senha errada</b>\n` +
      `Usuário: ${fmt.escapeHtml(name)}\nChat: <code>${fmt.escapeHtml(chatId)}</code>`
  );
}

module.exports = { handleStart, hasPassword: () => Boolean(ACCESS_PASSWORD) };
