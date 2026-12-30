// saida pra pedido pago que o bot nao consegue terminar (valor diferente, devolvido ou pago por fora)
const { Pedido } = require('./contatos');
const avisos = () => require('../telegram/zap'); // tarde pra nao dar require circular

const NA_MAO = 'resolvido na mão';
// credito fica de fora: fechar devolveria o saldo pro cliente
const pode = (p) => !(p.destino && p.destino.credito) && (p.status === 'DIVERGENTE' || (p.status === 'RECEBIDO' && p.recebe === 'BOB' && !p.pix_order_id));

// o cliente fica livre pra pedir de novo
async function resolver(p, por) {
  const [n] = await Pedido.update({ status: 'CANCELADO', motivo: NA_MAO, por }, { where: { id: p.id, status: ['DIVERGENTE', 'RECEBIDO'], pix_order_id: null } });
  await p.reload();
  if (n) await avisos().cartao(p);
  return n === 1;
}

module.exports = { NA_MAO, pode, resolver };
