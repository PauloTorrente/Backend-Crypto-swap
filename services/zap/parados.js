// cliente pagou e o pix dele nao saiu (servidor reiniciou no meio, ou ninguem viu o cartao): avisa a equipe
const { Pedido } = require('./contatos');
const { PixOrder, expired, friendlyError } = require('../telegram/pix');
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
  // alguem abriu o pix e nao confirmou, ou ele falhou: devolve o botao, senao o cliente ficava esquecido
  if (ordem && (['CANCELED', 'EXPIRED', 'FAILED'].includes(ordem.status) || (ordem.status === 'AWAITING' && expired(ordem)))) {
    const [venceu] = await PixOrder.update({ status: 'EXPIRED' }, { where: { id: ordem.id, status: 'AWAITING' } });
    if (ordem.status === 'AWAITING' && !venceu) return null; // confirmaram agora mesmo
    const motivo = ordem.status === 'FAILED' ? `o Pix falhou (${friendlyError({ message: ordem.error || 'sem motivo' })}). Confira o extrato antes de mandar de novo` : `Pix aberto por ${ordem.requested_by} não foi confirmado`;
    const [n] = await Pedido.update({ pix_order_id: null, pix_em: null, motivo }, { where: { id: p.id, status: 'RECEBIDO', pix_order_id: ordem.id } });
    if (!n) return null;
    await p.reload();
    return avisos().cartao(p, { alerta: 'O cliente já pagou e está esperando o Pix.' });
  }
  if (ordem || lembrados.has(p.id) || idade(p.updatedAt) < 10 * MIN) return null;
  lembrados.add(p.id);
  return avisos().cartao(p, { alerta: 'O cliente já pagou e está esperando o Pix.' });
}

module.exports = { conferir };
