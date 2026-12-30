// movimento do banco que o cartao do cambio ja mostrou nao precisa de outro aviso
const { DataTypes, Op } = require('sequelize');
const sequelize = require('../../config/database');
const baneco = require('../baneco.service');

const Config = sequelize.models.TelegramConfig || require('../../api/telegram/config.model')(sequelize, DataTypes);
const CHAVE = 'baneco_mov_usados';
const JANELA_MS = 3 * 3600000;

// quem explica esse movimento: QR pago de um pedido (entrada) ou pedido pago em bolivianos (saida)
async function candidatos(m) {
  const { Pedido, ensure } = require('../zap/contatos'); // tarde pra nao dar require circular
  await ensure();
  const valor = Math.abs(Number(m.amount));
  const desde = { [Op.gte]: new Date(Date.now() - JANELA_MS) };
  if (m.transactionType !== 'C') {
    const l = await Pedido.findAll({ where: { recebe: 'BRL', status: ['PAGANDO', 'CONCLUIDO'], bob: valor, updatedAt: desde }, order: [['id', 'ASC']] });
    return l.map((p) => `pedido:${p.id}`);
  }
  const { Cobro } = require('./cobro/store');
  const l = await Cobro.findAll({ where: { ambiente: baneco.ENV, status: 'PAID', paid_amount: valor, paid_at: desde }, order: [['id', 'ASC']] });
  return l.map((c) => `cobro:${c.id}`);
}

// cada pedido esconde so 1 movimento: se sair 2x o mesmo valor, o segundo aparece
async function jaMostrado(m) {
  const lista = await candidatos(m);
  if (!lista.length) return false;
  const r = await Config.findByPk(CHAVE);
  const usados = r && r.valor ? JSON.parse(r.valor) : [];
  const livre = lista.find((x) => !usados.includes(x));
  if (!livre) return false;
  await Config.upsert({ chave: CHAVE, valor: JSON.stringify([...usados, livre].slice(-300)), por: 'bot' });
  return true;
}

module.exports = { jaMostrado };
