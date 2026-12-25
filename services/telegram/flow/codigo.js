// confere o codigo do authenticator nas conversas do robo; 3 erros encerra e avisa a equipe
const totp = require('../totp');
const { broadcast } = require('../bot');
const { end, ask, cancelRow, esc } = require('./session');

const MAX = 3;

async function codigoCerto(ctx, s, text, para = 'liberar o robô') {
  if (totp.verify(ctx.chatId, text)) return true;
  s.data.erros = (s.data.erros || 0) + 1;
  if (s.data.erros < MAX) {
    await ask(ctx, `❌ Código errado ou já usado (${s.data.erros}/${MAX}). Manda de novo.`, [cancelRow(s)]);
    return false;
  }
  end(ctx.chatId);
  await ctx.sendTo(ctx.chatId, `⛔ Código errado ${MAX} vezes: cancelado, nada foi pago.`);
  await broadcast(`🚨 <b>Código do Authenticator errado ${MAX}x</b> para ${para}\nUsuário: ${esc(ctx.name)} · Chat: <code>${esc(ctx.chatId)}</code>`);
  return false;
}

module.exports = { codigoCerto };
