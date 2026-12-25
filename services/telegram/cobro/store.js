// cobros no banco de dados: cria, consulta no Banco Economico, marca pago e avisa
const crypto = require('crypto');
const { DataTypes, Op } = require('sequelize');
const sequelize = require('../../../config/database');
const baneco = require('../../baneco.service');
const gowd = require('../../gowd.service');
const fmt = require('../format');
const { broadcast } = require('../bot');
const { fechando } = require('../../andamento');

const Cobro = require('../../../api/cobros/cobro.model')(sequelize, DataTypes);

const DIAS = Number(process.env.BANECO_QR_DIAS || 1); // dias ate vencer
const POLL_MS = 20000; // plano B: se o aviso do banco nao chegar
const BOLIVIA_MS = 4 * 3600000; // utc-4

let tableOk = false;
async function ensureTable() {
  if (tableOk) return;
  await Cobro.sync(); // cria a tabela se nao existir
  tableOk = true;
}

// data yyyy-MM-dd na bolivia, daqui a n dias
const dia = (n = 0) => new Date(Date.now() - BOLIVIA_MS + n * 86400000).toISOString().slice(0, 10);

async function criar({ chatId, name, amount, client }) {
  await ensureTable();
  const cobro = await Cobro.create({
    ambiente: baneco.ENV,
    transaction_id: `DJ${Date.now().toString(36)}${crypto.randomBytes(4).toString('hex')}`.toUpperCase(),
    chat_id: chatId, requested_by: name, client_name: client || null, amount, due_date: dia(DIAS),
  });
  try {
    const { qrId, png } = await baneco.generateQR({
      transactionId: cobro.transaction_id, amount, dueDate: cobro.due_date, description: client ? `Pago ${client}` : `Pago ${cobro.transaction_id}`,
    });
    await cobro.update({ qr_id: qrId, status: 'PENDING' });
    return { cobro, png };
  } catch (err) {
    await cobro.update({ status: 'ERROR', error: err.message });
    throw err;
  }
}

async function findByQr(qrId) {
  await ensureTable();
  return Cobro.findOne({ where: { qr_id: qrId, ambiente: baneco.ENV } });
}

function pagoMsg(c) {
  const quando = c.paid_at.toLocaleString('pt-BR', { timeZone: 'America/La_Paz' }).replace(',', '');
  const art = fmt.card(['<<<  $  QR  PAGADO  $  <<<'], [`+ ${fmt.money(c.paid_amount, 'BOB')}`, '[ OK ] CONFIRMADO'], [
    ['Cliente', c.client_name], ['Pagador', c.payer_name], ['Conta', c.payer_account], ['Banco', c.payer_bank],
    ['Data', quando], ['Pedido', c.requested_by],
  ]);
  const teste = c.ambiente === 'prd' ? '' : '🧪 <b>Ambiente de teste: não é dinheiro de verdade.</b>\n';
  const difere = Number(c.paid_amount) === Number(c.amount) ? '' : `⚠️ <b>Valor diferente do cobrado</b> (${fmt.money(c.amount, 'BOB')})\n`;
  return fmt.wrapPre('💰 <b>Cobro por QR pago</b>', art, `${teste}${difere}🔑 QR: <code>${fmt.escapeHtml(c.qr_id)}</code>`);
}

// webhook e consulta podem chegar juntos: so quem mudar a linha manda o aviso
async function marcarPago(cobro, p) {
  const pagoEm = new Date(`${String(p.paymentDate).slice(0, 10)}T${p.paymentTime}-04:00`);
  const [n] = await Cobro.update({
    status: 'PAID', paid_amount: p.amount, paid_at: Number.isNaN(pagoEm.getTime()) ? new Date() : pagoEm,
    payer_name: p.senderName, payer_account: p.senderAccount, payer_bank: p.senderBankCode,
  }, { where: { id: cobro.id, status: { [Op.ne]: 'PAID' } } });
  if (n) gowd.aquecer();
  await cobro.reload();
  if (!n) return;
  // qr de pedido do whatsapp: anda na hora (sem esperar a conferencia de 15s nem segurar a resposta pro banco)
  const zap = require('../../zap/pedidos');
  const ped = await zap.Pedido.findOne({ where: { cobro_id: cobro.id, status: 'PAGAR' } }).catch(() => null);
  if (ped) zap.conferirCobro(ped).catch((err) => console.error(`⚠️ Pedido do QR ${cobro.id}:`, err.message));
  await broadcast(pagoMsg(cobro)); // por ultimo: o pix do cliente nao espera o aviso
}

// confere no banco e atualiza o status
async function refresh(cobro) {
  if (cobro.status === 'PAID') return 'PAID';
  const { code, payment } = await baneco.statusQR(cobro.qr_id);
  if (code === 1 && payment) await marcarPago(cobro, payment);
  else if (code === 9) await cobro.update({ status: 'CANCELED' });
  else if (code === 0 && cobro.status === 'PENDING' && cobro.due_date < dia()) await cobro.update({ status: 'EXPIRED' });
  return cobro.status;
}

async function cancelar(cobro) {
  if ((await refresh(cobro)) !== 'PENDING') return cobro.status; // pode ter sido pago agora
  await baneco.cancelQR(cobro.qr_id);
  await cobro.update({ status: 'CANCELED' });
  return 'CANCELED';
}

async function listar() {
  await ensureTable();
  return Cobro.findAll({ where: { ambiente: baneco.ENV, qr_id: { [Op.ne]: null } }, order: [['id', 'DESC']], limit: 10 });
}

const buscar = async (id) => {
  await ensureTable();
  return Cobro.findOne({ where: { id: Number(id) || 0, ambiente: baneco.ENV, qr_id: { [Op.ne]: null } } });
};

async function conferirPendentes() {
  await ensureTable();
  const list = await Cobro.findAll({ where: { ambiente: baneco.ENV, status: 'PENDING' }, order: [['id', 'ASC']] });
  for (const c of list) await refresh(c).catch((err) => console.error(`⚠️ Cobro ${c.id}:`, err.message));
}

// plano B se o aviso do banco nao chegar: confere os pendentes a cada 20s
function scheduleCobros() {
  if (!baneco.configured()) return;
  setTimeout(async () => {
    if (fechando()) return; // o servidor novo ja cuida
    await conferirPendentes().catch((err) => console.error('⚠️ Cobros:', err.message));
    scheduleCobros();
  }, POLL_MS);
}

module.exports = { Cobro, criar, findByQr, refresh, cancelar, listar, buscar, conferirPendentes, scheduleCobros };
