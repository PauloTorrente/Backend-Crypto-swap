// pix que caiu na gowd: acha o pedido do whatsapp esperando esse valor e marca recebido sozinho
const { DataTypes, Op } = require('sequelize');
const sequelize = require('../../config/database');
const { Pedido, ensure } = require('./contatos');
const pedidos = require('./pedidos');
const Config = sequelize.models.TelegramConfig || require('../../api/telegram/config.model')(sequelize, DataTypes);

const JANELA_MS = () => (pedidos.MINUTOS + 30) * 60000; // prazo do pix + folga

// a gowd repete o aviso: guarda no banco (sobrevive a restart) pra um pix nunca pagar 2 pedidos
async function primeiraVez(p) {
  const ref = p.id || p.endToEndId;
  if (!ref) return true;
  try { await Config.create({ chave: `payin:${ref}`.slice(0, 250), valor: new Date().toISOString(), por: 'GOWD' }); return true; } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') return false;
    throw err;
  }
}

// cliente pagou o codigo de um pedido que ja foi cancelado ou venceu
async function fechado(ref, valor) {
  const desde = new Date(Date.now() - 24 * 3600000);
  const lista = await Pedido.findAll({ where: { recebe: 'BRL', status: ['CANCELADO', 'EXPIRADO'], createdAt: { [Op.gte]: desde } }, order: [['id', 'DESC']] });
  return lista.find((x) => (ref ? x.id === ref : Math.abs(Number(x.brl) - valor) < 0.005)) || null;
}

// true = era de um pedido, 'repetido' = a gowd ja tinha avisado
// so marca se tiver certeza: o txid DJZAP<id> no pix, ou um unico pedido com esse valor
async function doPix(p) {
  if (!p || p.status !== 'PAID') return null;
  const valor = Math.round(Math.abs(Number((p.amount || {}).value)) * 100) / 100;
  if (!(valor > 0)) return null;
  await ensure();
  if (!(await primeiraVez(p))) return 'repetido';
  const desde = new Date(Date.now() - JANELA_MS());
  const lista = await Pedido.findAll({ where: { recebe: 'BRL', status: 'PAGAR', [Op.or]: [{ pix_em: { [Op.gte]: desde } }, { createdAt: { [Op.gte]: desde } }] } }); // pix_em: quem ficou em revisao tem o prazo inteiro
  const tudo = JSON.stringify(p);
  const ref = Number((tudo.match(/DJZAP(\d+)/) || [])[1]) || null;
  const pelaRef = ref && lista.find((x) => x.id === ref);
  const mesmos = lista.filter((x) => Math.abs(Number(x.brl) - valor) < 0.005);
  const velho = await fechado(ref, valor);
  // codigo de outro pedido, ou igual ao cancelado de outro cliente: nao chuta
  const unico = !ref && mesmos.length === 1 && !(velho && velho.contato_id !== mesmos[0].contato_id) ? mesmos[0] : null;
  const alvo = pelaRef && Math.abs(Number(pelaRef.brl) - valor) < 0.005 ? pelaRef : unico;
  if (!alvo) {
    const x = velho || pelaRef;
    if (x) {
      await require('../telegram/bot').broadcast(`🚨 Caiu um Pix de R$ ${valor.toFixed(2)} que parece ser do pedido WhatsApp #${x.id} (R$ ${Number(x.brl).toFixed(2)}${velho ? ', já cancelado ou vencido' : ', valor diferente'}). Confira quem pagou e resolva na mão.`);
      return null;
    }
    if (mesmos.length > 1) await require('../telegram/bot').broadcast(`⚠️ Pix de R$ ${valor.toFixed(2)} caiu e ${mesmos.length} pedidos do WhatsApp esperam esse valor: marque o certo na mão.`);
    return null;
  }
  return pedidos.recebido(alvo, 'Pix conferido pela GOWD', (p.payer || {}).name);
}

module.exports = { doPix };
