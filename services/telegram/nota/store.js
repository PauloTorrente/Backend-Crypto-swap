// tabela das notas + achar o valor da nota a partir do pix/cambio
const { DataTypes, Op } = require('sequelize');
const sequelize = require('../../../config/database');
const Nota = require('../../../api/telegram/nota.model')(sequelize, DataTypes);
const Cambio = require('../../../api/cambios/cambios.model');
const { withProfit } = require('../../../api/cambios/cambios.service');
const { PixOrder } = require('../pix/orders');
const nfse = require('../../nfse/dps');

let tableOk = false;
async function ensureTable() {
  if (tableOk) return;
  await Nota.sync(); // cria a tabela se nao existir
  tableOk = true;
}

// proximo numero do dps no ambiente, comeca em NFSE_NUMERO_INICIAL
async function nextNumero() {
  const max = await Nota.max('numero_dps', { where: { ambiente: nfse.AMBIENTE } });
  return Math.max(Number(max) || 0, Number(process.env.NFSE_NUMERO_INICIAL || 1) - 1) + 1;
}

// nota que ja existe pro pix (processando ou autorizada), pra nao emitir 2x
const activeFor = (orderId) =>
  Nota.findOne({ where: { pix_order_id: orderId, ambiente: nfse.AMBIENTE, status: ['processando', 'autorizado'] } });

// nota avulsa repetida: mesmo tomador e valor nas ultimas 24h
const avulsaIgual = (d) => Nota.findOne({ where: {
  ambiente: nfse.AMBIENTE, pix_order_id: null, tomador_doc: d.doc, valor: d.valor,
  status: ['processando', 'autorizado'], createdAt: { [Op.gte]: new Date(Date.now() - 86400000) },
} });

// valor da nota: lucro do cambio ou o total do pix, conforme NFSE_BASE
async function valorFor(order) {
  if (nfse.base() === 'total') return { valor: Number(order.amount), cambio: null };
  if (!order.cambio_id) return { valor: null, cambio: null };
  const c = await Cambio.findByPk(order.cambio_id);
  if (!c) return { valor: null, cambio: null };
  const r = withProfit(c);
  const lucro = Math.round(Number(r.profit_brl) * 100) / 100;
  return { valor: lucro > 0 ? lucro : null, cambio: r };
}

module.exports = { Nota, PixOrder, ensureTable, nextNumero, activeFor, avulsaIgual, valorFor };
