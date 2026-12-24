// pix que caiu na gowd: acha o pedido do whatsapp esperando esse valor e marca recebido sozinho
const { Op } = require('sequelize');
const { Pedido, ensure } = require('./contatos');
const pedidos = require('./pedidos');

const JANELA_MS = () => (pedidos.MINUTOS + 30) * 60000; // prazo do pix + folga

// so marca se tiver certeza: o txid DJZAP<id> no pix, ou um unico pedido com esse valor
async function doPix(p) {
  if (!p || p.status !== 'PAID') return null;
  const valor = Math.round(Math.abs(Number((p.amount || {}).value)) * 100) / 100;
  if (!(valor > 0)) return null;
  await ensure();
  const lista = await Pedido.findAll({ where: { recebe: 'BRL', status: 'PAGAR', createdAt: { [Op.gte]: new Date(Date.now() - JANELA_MS()) } } });
  const tudo = JSON.stringify(p);
  const pelaRef = lista.find((x) => new RegExp(`DJZAP${x.id}(?!\\d)`).test(tudo));
  const mesmos = lista.filter((x) => Math.abs(Number(x.brl) - valor) < 0.005);
  const alvo = pelaRef && Math.abs(Number(pelaRef.brl) - valor) < 0.005 ? pelaRef : mesmos.length === 1 ? mesmos[0] : null;
  if (!alvo) {
    if (mesmos.length > 1) await require('../telegram/bot').broadcast(`⚠️ Pix de R$ ${valor.toFixed(2)} caiu e ${mesmos.length} pedidos do WhatsApp esperam esse valor: marque o certo na mão.`);
    return null;
  }
  return pedidos.recebido(alvo, 'Pix conferido pela GOWD');
}

module.exports = { doPix };
