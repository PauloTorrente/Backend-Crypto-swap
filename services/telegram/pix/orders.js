// pedidos de pix no banco, limites e registro do cambio
const { DataTypes, Op } = require('sequelize');
const sequelize = require('../../../config/database');
const fmt = require('../format');
const cambios = require('../../../api/cambios/cambios.service');

const PixOrder = require('../../../api/telegram/pixorder.model')(sequelize, DataTypes);

const MAX_VALUE = Number(process.env.PIX_MAX_VALUE || 50000);

const DAILY_LIMIT = Number(process.env.PIX_DAILY_LIMIT || 80000);

// modo noturno ligado (pelo botao ou /noturno) o maximo por pix cai pra 5 mil
const noturno = require('../noturno');
const maxValue = () => (noturno.ativo() ? Math.min(noturno.NIGHT_MAX, MAX_VALUE) : MAX_VALUE);
const maxLabel = () => (noturno.ativo() ? `limite do modo noturno: ${fmt.money(maxValue())}` : `limite por Pix: ${fmt.money(MAX_VALUE)}`);

const CONFIRM_MS = Number(process.env.PIX_CONFIRM_MINUTES || 5) * 60000;

const ADMIN_IDS = (process.env.TELEGRAM_ADMIN_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);

const MAX_CODE_TRIES = 3;

const pendingCode = new Map(); // chats esperando o codigo do authenticator

const canSend = (chatId) => ADMIN_IDS.length === 0 || ADMIN_IDS.includes(String(chatId));

// o sync nao cria coluna nova em tabela que ja existe, entao cria aqui
let schemaOk = false;

async function ensureSchema() {
  if (schemaOk) return;
  const qi = sequelize.getQueryInterface();
  const table = PixOrder.getTableName();
  const cols = await qi.describeTable(table);
  for (const name of ['qrcode_data', 'receiver_name', 'receiver_city', 'client_kind', 'client_code',
    'client_name', 'kyc_id', 'bob_amount', 'cambio_id']) {
    if (!cols[name]) await qi.addColumn(table, name, PixOrder.rawAttributes[name]);
  }
  schemaOk = true;
}

async function sentToday() {
  // meia noite de hoje no horario de sp
  const sp = new Date(Date.now() - 3 * 3600000);
  const since = new Date(Date.UTC(sp.getUTCFullYear(), sp.getUTCMonth(), sp.getUTCDate(), 3, 0, 0));
  const total = await PixOrder.sum('amount', {
    where: { status: { [Op.in]: ['SENDING', 'SENT'] }, createdAt: { [Op.gte]: since } },
  });
  return Number(total || 0);
}

// chaves que ja foram usadas com esse cliente
async function keyHistory({ client_code, client_name }) {
  if (!client_code && !client_name) return [];
  await ensureSchema();
  const where = { status: 'SENT', ...(client_code ? { client_code } : { client_name }) };
  const rows = await PixOrder.findAll({ where, order: [['createdAt', 'DESC']], limit: 50 });
  const seen = new Map();
  for (const r of rows) {
    if (r.key_type === 'QRCODE') continue;
    const k = seen.get(r.pix_key) || { key: r.pix_key, type: r.key_type, count: 0 };
    k.count += 1;
    seen.set(r.pix_key, k);
  }
  return [...seen.values()];
}

const expired = (order) => Date.now() - new Date(order.createdAt).getTime() > CONFIRM_MS;

// registra o cambio depois que o pix sai
async function registerCambio(order, edit, r) {
  try {
    const client = order.client_kind === 'KYC'
      ? `${String(order.client_code).replace(/\.0+$/, '')} · ${order.client_name}` // numero e nome do kyc, ex: 3 · Samuel
      : `${order.client_kind === 'RAPIDO' ? 'Rápido' : 'P2P'} · ${order.client_name}`;
    const c = await cambios.create({
      client: client.replace(/\s+/g, ' ').slice(0, 120), // o registro aceita ate 120 letras
      currency_received: 'BOB',
      amount_received: Number(order.bob_amount),
      amount_delivered: Number(order.amount),
      note: `Pix via bot (${order.requested_by}) ${order.id}`,
    });
    await order.update({ cambio_id: c.id });
    await edit(fmt.pixResult(order, 'SENT', { ...r, lucro: c.profit_brl }) + `\n📒 Câmbio registrado: <b>#${c.id}</b>`);
  } catch (err) {
    console.error('⚠️ Pix enviado mas câmbio não registrado:', err.message);
    await edit(fmt.pixResult(order, 'SENT', r) + '\n⚠️ <b>Câmbio NÃO registrado</b>: registre pela tela de câmbios.');
  }
}

function friendlyError(err) {
  let m = String(err.message || '');
  // a gowd manda json dentro do erro, pega so a mensagem
  const inner = m.match(/"message"\s*:\s*"([^"]+)"/);
  if (inner) m = inner[1];
  if (/Pix key not found|Entidade não encontrada|Consulta Chave/i.test(m)) return 'Chave Pix não encontrada';
  if (/lookup limit|limit was reached/i.test(m)) return 'Banco Central limitou a consulta da chave Pix. Espere 1 minuto e faça o /pix de novo';
  if (/insufficient|saldo/i.test(m)) return 'Saldo insuficiente';
  if (err.status === 403 || /Cloudflare|blocked/i.test(m)) return 'GOWD bloqueou o acesso (IP não liberado?)';
  return m.replace(/^GOWD HTTP \d+: /, '').slice(0, 120);
}

module.exports = { PixOrder, MAX_VALUE, DAILY_LIMIT, maxValue, maxLabel, CONFIRM_MS, MAX_CODE_TRIES, pendingCode, canSend, ensureSchema, sentToday, keyHistory, expired, registerCambio, friendlyError };
