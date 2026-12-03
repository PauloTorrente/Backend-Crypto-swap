// avisos que chegam de fora: login no sistema e webhook da gowd
const fmt = require('./format');
const receipt = require('../receipt.service');
const { broadcast, broadcastPhoto } = require('./bot');

const notifyLogin = (data) => broadcast(fmt.loginAttempt({ ...data, timestamp: new Date().toISOString() }));

async function notifyGowdEvent(p) {
  const dir = fmt.gowdDirection(p);
  if (!dir) {
    console.log('ℹ️ GOWD evento não-Pix:', JSON.stringify(p).slice(0, 1000)); // payload inteiro fica no log
    return broadcast(fmt.gowdOther(p));
  }
  await broadcast(fmt.gowdEvent(p));
  // pix enviado e concluido manda o comprovante em imagem tambem
  if (dir === 'out' && p.status === 'PAID') {
    try {
      const png = receipt.pixSentReceipt(p);
      const e2e = p.endToEndId ? `\n🔑 <code>${fmt.escapeHtml(p.endToEndId)}</code>` : '';
      await broadcastPhoto(png, `🧾 <b>Comprovante do Pix enviado</b>${e2e}`, `comprovante-${p.endToEndId || p.id || 'pix'}.png`);
    } catch (err) {
      console.error('⚠️ Erro ao gerar comprovante:', err.message);
    }
  }
}

module.exports = { notifyLogin, notifyGowdEvent };
