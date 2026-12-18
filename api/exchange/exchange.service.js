const LiveExchangeRepository = require('./exchange.live.repository');
const sequelize = require('../../config/database');
const { DataTypes, Op } = require('sequelize');
const ExchangeRate = require('./exchange.model')(sequelize, DataTypes);
const PairRateHistory = require('./exchange.history.model')(sequelize, DataTypes);

const USDT = 'USDT';
const PAIR_MARGIN = 0.035; // margem somada/subtraida da cotacao BOB/BRL
const PAIRS = ['BRL-BOB', 'BOB-BRL'];

const repo = new LiveExchangeRepository();
const hasDatabase = Boolean(process.env.DATABASE_URL);
const mid = r => (parseFloat(r.buy_rate) + parseFloat(r.sell_rate)) / 2;

// formato que a API devolve (spread zerado de proposito, a margem fica no par)
function comMedia(rate) {
  const r = rate.toJSON ? rate.toJSON() : rate;
  return { ...r, buy_rate: parseFloat(r.buy_rate), sell_rate: parseFloat(r.sell_rate), spread: 0, mid_rate: parseFloat(mid(r).toFixed(2)) };
}

async function getAllRates() {
  try {
    return (await repo.getAllRates()).map(comMedia);
  } catch {
    throw new Error('Failed to retrieve exchange rates');
  }
}

async function getRate(code) {
  const rate = await repo.getRateByCurrency(code);
  if (!rate) throw new Error(`Currency ${code} not found`);
  return comMedia(rate);
}

// BOB/BRL pela media de cada moeda em USDT; BOB->BRL soma a margem, BRL->BOB tira
async function getPairRates() {
  const [bob, brl] = await Promise.all([repo.getRateByCurrency('BOB'), repo.getRateByCurrency('BRL')]);
  if (!bob || !brl) throw new Error('BOB or BRL not found');
  const bobPerBrl = mid(bob) / mid(brl);
  return { bob_per_brl: bobPerBrl, margin: PAIR_MARGIN, BOB_BRL: bobPerBrl + PAIR_MARGIN, BRL_BOB: bobPerBrl - PAIR_MARGIN };
}

// preco atual de 1 USDT em cada moeda + o detalhe de cada corretora
async function getUsdtPrices() {
  const prices = {};
  for (const r of await repo.getAllRates()) {
    if (r.currency_code !== USDT) prices[r.currency_code] = { mid: mid(r), sources: r.sources };
  }
  return prices;
}

// busca as cotacoes e, com banco, atualiza exchange_rates e grava uma linha no historico
async function saveSnapshot() {
  const pairs = await getPairRates();
  if (!hasDatabase) return pairs;

  const prices = {};
  for (const { id, sources, ...row } of await repo.getAllRates()) {
    if (row.currency_code === USDT) continue; // USDT e fixo em 1 e o model exige buy > sell
    prices[row.currency_code] = sources;
    await ExchangeRate.upsert(row, { conflictFields: ['currency_code'] });
  }
  await PairRateHistory.create({ bob_per_brl: pairs.bob_per_brl, bob_brl: pairs.BOB_BRL, brl_bob: pairs.BRL_BOB, margin: pairs.margin, prices });
  return pairs;
}

// db.sync() nao altera tabela existente, entao cria a coluna prices na mao se faltar
async function ensureHistorySchema() {
  const qi = sequelize.getQueryInterface();
  const table = PairRateHistory.getTableName();
  if ((await qi.describeTable(table)).prices) return;
  await qi.addColumn(table, 'prices', { type: DataTypes.JSONB, allowNull: true });
  console.log('✅ Coluna "prices" adicionada em pair_rate_history');
}

// percorre o historico em lotes por id pra nao carregar tudo na memoria
async function* iterateHistory(from, to, batchSize = 5000) {
  if (!hasDatabase) throw new Error('Histórico indisponível: banco de dados não configurado');
  let lastId = 0;
  while (true) {
    const rows = await PairRateHistory.findAll({
      where: { id: { [Op.gt]: lastId }, created_at: { [Op.between]: [from, to] }, prices: { [Op.ne]: null } },
      order: [['id', 'ASC']],
      limit: batchSize,
      raw: true
    });
    if (!rows.length) return;
    yield rows;
    lastId = rows.at(-1).id;
  }
}

async function convertCurrency(from, to, amount) {
  if (!PAIRS.includes(`${from}-${to}`)) throw new Error(`Currency pair ${from}-${to} not supported`);
  if (amount <= 0) throw new Error('Amount must be greater than zero');
  const pairs = await getPairRates();
  const rateUsed = from === 'BRL' ? pairs.BRL_BOB : pairs.BOB_BRL;
  return {
    originalAmount: amount,
    fromCurrency: from,
    toCurrency: to,
    finalAmount: from === 'BRL' ? amount * rateUsed : amount / rateUsed,
    rates: { bob_per_brl: pairs.bob_per_brl, margin: pairs.margin, rateUsed }
  };
}

module.exports = {
  repo,
  hasDatabase,
  getAllRates,
  getRate,
  getPairRates,
  getUsdtPrices,
  saveSnapshot,
  ensureHistorySchema,
  iterateHistory,
  convertCurrency
};
