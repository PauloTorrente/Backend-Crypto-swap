// avisos que chegam de fora: login no sistema e webhook da gowd
const fmt = require('./format');
const receipt = require('../receipt.service');
const { broadcast, broadcastPhoto } = require('./bot');
const { confirmarPeloWebhook } = require('./pix/resultado');
const { lucroDoPix } = require('./pix/lucro');

const notifyLogin = (data) => broadcast(fmt.loginAttempt({ ...data, timestamp: new Date().toISOString() }));

async function notifyGowdEvent(p) {
  await confirmarPeloWebhook(p, broadcast).catch((err) => console.error('⚠️ Confirmar Pix pelo webhook:', err.message));
  const dir = fmt.gowdDirection(p);
  // guarda o pix pago pra conciliacao automatica do /relatorio
  require('../relatorio/coleta').doWebhook(p, dir).catch((err) => console.error('⚠️ Guardar Pix da GOWD:', err.message));
  if (!dir) {
    console.log('ℹ️ GOWD evento não-Pix:', JSON.stringify(p).slice(0, 1000)); // payload inteiro fica no log
    return broadcast(fmt.gowdOther(p));
  }
  const lucro = dir === 'out' && p.status === 'PAID' ? await lucroDoPix(p).catch((err) => console.error('⚠️ Lucro do Pix:', err.message)) : null;
  await broadcast(fmt.gowdEvent(p, lucro));
  // pix que entrou pode ser o pagamento de um pedido do whatsapp
  if (dir === 'in') await require('../zap/payin').doPix(p).catch((err) => console.error('⚠️ Pix recebido x pedido:', err.message));
  // pix enviado e concluido manda o comprovante em imagem tambem
  if (dir === 'out' && p.status === 'PAID') {
    try {
      const png = receipt.pixSentReceipt(p);
      const e2e = p.endToEndId ? `\n🔑 <code>${fmt.escapeHtml(p.endToEndId)}</code>` : '';
      await broadcastPhoto(png, `🧾 <b>Comprovante do Pix enviado</b>${e2e}`, `comprovante-${p.endToEndId || p.id || 'pix'}.png`);
      // cliente no whatsapp recebe so o comprovante do cambio (bob e brl); sem ele, o do pix
      const cs = await require('./comprovante/auto').pngsDoPix(p).catch((e) => { console.error('⚠️ Comprovantes do câmbio:', e.message); return null; });
      const cli = require('../zap/comprovante');
      await (cs ? cli.aoCliente(p, cs.cambio, 'cambio') : cli.aoCliente(p, png)).catch((e) => console.error('⚠️ Comprovante ao cliente no WhatsApp:', e.message));
      try {
        if (cs) {
          const tag = p.endToEndId || p.id || 'cambio';
          await broadcastPhoto(cs.usdt, '🧾 <b>Comprovante de ordem USDT</b> (cotação de mercado)', `ordem-${tag}.png`);
          await broadcastPhoto(cs.cambio, '🧾 <b>Comprovante de câmbio</b> (valores em BOB e BRL)', `cambio-${tag}.png`);
        }
      } catch (e) { console.error('⚠️ Comprovantes do câmbio:', e.message); }
    } catch (err) {
      console.error('⚠️ Erro ao gerar comprovante:', err.message);
    }
  }
}

module.exports = { notifyLogin, notifyGowdEvent };
