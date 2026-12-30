// comprovantes juntos num album so, respondendo ao cartao do cambio
const bot = require('./bot');

const API = `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN || ''}`;

async function enviar(chatId, fotos, legenda, responde) {
  const form = new FormData();
  form.append('chat_id', chatId);
  form.append('media', JSON.stringify(fotos.map((f, i) => ({ type: 'photo', media: `attach://f${i}`, ...(i === 0 && !responde && { caption: legenda, parse_mode: 'HTML' }) }))));
  if (responde) form.append('reply_parameters', JSON.stringify({ message_id: responde, allow_sending_without_reply: true }));
  fotos.forEach((f, i) => form.append(`f${i}`, new Blob([f.png], { type: 'image/png' }), f.nome));
  const res = await fetch(`${API}/sendMediaGroup`, { method: 'POST', body: form, signal: AbortSignal.timeout(30000) });
  if (!res.ok) console.error(`⚠️ Telegram sendMediaGroup ${res.status}: ${await res.text()}`);
  return res.ok;
}

// fotos = [{ png, nome }]. Respondendo ao cartao vai sem legenda, pronto pra encaminhar pro cliente; nunca por o lucro aqui
async function album(fotos, legenda, msgs = {}) {
  const lista = fotos.filter((f) => f && f.png);
  if (!lista.length || !bot.enabled()) return;
  await bot.paraTodos('mandar comprovantes', async (chatId) => {
    if (lista.length > 1 && (await enviar(chatId, lista, legenda, msgs[chatId]))) return;
    for (const f of lista) await bot.sendPhoto(chatId, f.png, msgs[chatId] ? '' : legenda, f.nome, undefined, msgs[chatId]);
  });
}

module.exports = { album };
