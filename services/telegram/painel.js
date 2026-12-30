// manda o painel em imagem com uma legenda curta; se a imagem falhar vai o texto completo
const { sendTo, sendPhoto, paraTodos, saiu, enabled } = require('./bot');

function desenhar(fazer) {
  try { return fazer(require('../painel.telas')); } catch (err) {
    console.error('⚠️ Painel em imagem:', err.message);
    return null;
  }
}

async function entregar(chatId, png, { legenda, texto, teclado, nome = 'donjuan.png' }) {
  if (png) {
    const res = await sendPhoto(chatId, png, legenda, nome, teclado).catch((err) => console.error('⚠️ Painel, envio:', err.message));
    if (res && (res.ok || res.status === 403)) return res; // 403 = bloqueou o bot, o texto tambem nao chega
  }
  return sendTo(chatId, texto || legenda, teclado);
}

// fazer = (telas) => png
const mandar = (chatId, fazer, op) => entregar(chatId, desenhar(fazer), op);

async function todos(fazer, op) {
  if (!enabled()) return null;
  const png = desenhar(fazer);
  return paraTodos('mandar painel', async (chatId) => saiu(chatId, await entregar(chatId, png, op)));
}

module.exports = { mandar, todos };
