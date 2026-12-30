// lucro do cambio que esse pix pagou, pra mostrar no cartao de PIX ENVIADO
const { Op } = require('sequelize');
const { PixOrder } = require('./orders');
const Cambio = require('../../../api/cambios/cambios.model');
const { withProfit } = require('../../../api/cambios/cambios.service');

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// pedido de pix do bot que gerou esse aviso da gowd
async function ordemDoPix(p) {
  const m = String(p.code || '').match(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/i);
  return m ? PixOrder.findByPk(m[0]) : p.id ? PixOrder.findOne({ where: { gowd_id: p.id } }) : null;
}

// p = aviso da gowd; null quando o pix nao tem cambio (transferencia direta)
async function lucroDoPix(p, ms = 1000) {
  const order = await ordemDoPix(p);
  if (!order || !order.bob_amount) return null;
  for (let i = 0; i < 6; i++) { // o aviso pode chegar antes do cambio ser registrado
    if (i) await espera(ms);
    const c = await Cambio.findOne({ where: { note: { [Op.endsWith]: order.id } } });
    if (c) return withProfit(c).profit_brl;
  }
  return null;
}

module.exports = { lucroDoPix, ordemDoPix };
