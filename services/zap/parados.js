// cliente pagou e o pix dele nao saiu (servidor reiniciou no meio, ou ninguem viu o cartao): avisa a equipe
const { Pedido } = require('./contatos');
const { PixOrder } = require('../telegram/pix');
const { broadcast } = require('../telegram/bot');
const avisos = () => require('../telegram/zap'); // tarde pra nao dar require circular

const MIN = 60000;
const lembrados = new Set();
const idade = (x) => Date.now() - new Date(x).getTime();

async function conferir(p, ordem) {
  if (p.recebe !== 'BOB' || idade(p.createdAt) > 24 * 60 * MIN) return null;
  // automatico criou o pix e parou antes de mandar: cancela esse e devolve o botao
  if (ordem && ordem.status === 'AWAITING' && ordem.requested_by === 'WhatsApp automático' && idade(ordem.createdAt) > 3 * MIN) {
    const [n] = await PixOrder.update({ status: 'CANCELED', error: 'parou antes de enviar' }, { where: { id: ordem.id, status: 'AWAITING' } });
    if (!n) return null;
    await Pedido.update({ pix_order_id: null, motivo: 'o Pix automático parou antes de sair' }, { where: { id: p.id, pix_order_id: ordem.id } });
    await p.reload();
    return avisos().cartao(p);
  }
  if (ordem || lembrados.has(p.id) || idade(p.updatedAt) < 10 * MIN) return null;
  lembrados.add(p.id);
  await broadcast(`⏰ <b>O cliente do pedido #${p.id} já pagou e está esperando o Pix.</b>`);
  return avisos().cartao(p);
}

module.exports = { conferir };
