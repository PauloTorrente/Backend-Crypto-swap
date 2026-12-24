const service = require('./exchange.service');

const now = () => new Date().toISOString();
const fix = (v, d) => parseFloat(v).toFixed(d);

function fail(res, status, message, error) {
  console.error(`❌ ${message}:`, error.message);
  res.status(status).json({ success: false, message, ...(status < 500 && { error: error.message }) }); // erro interno fica so no log
}

const formatRate = r => ({
  id: r.id,
  currency_code: r.currency_code,
  currency_name: r.currency_name,
  rate_type: r.rate_type,
  buy_rate: fix(r.buy_rate, 2),
  sell_rate: fix(r.sell_rate, 2),
  bank_fee: fix(r.bank_fee, 4),
  platform_fee: fix(r.platform_fee, 4),
  spread: fix(r.spread, 2),
  mid_rate: fix(r.mid_rate, 2),
  last_updated: r.last_updated
});

async function getAllRates(req, res) {
  try {
    res.json({ success: true, data: (await service.getAllRates()).map(formatRate), timestamp: now() });
  } catch (error) {
    fail(res, 500, 'Failed to load exchange rates', error);
  }
}

async function getRate(req, res) {
  const code = String(req.params.currencyCode).toUpperCase();
  try {
    res.json({ success: true, data: formatRate(await service.getRate(code)) });
  } catch (error) {
    if (/not found/.test(error.message)) return res.status(404).json({ success: false, message: `Currency ${code} not found` });
    fail(res, 500, 'Failed to fetch rate', error);
  }
}

async function getPairRates(req, res) {
  try {
    const p = await service.getPairRates();
    res.json({
      success: true,
      data: { bob_per_brl: p.bob_per_brl.toFixed(4), margin: p.margin.toFixed(3), BOB_BRL: p.BOB_BRL.toFixed(4), BRL_BOB: p.BRL_BOB.toFixed(4) },
      timestamp: now()
    });
  } catch (error) {
    fail(res, 500, 'Failed to load pair rates', error);
  }
}

async function convert(req, res) {
  const { from, to, amount } = req.body || {};
  if (!from || !to || !amount) return res.status(400).json({ success: false, message: 'Parameters "from", "to" and "amount" are required' });
  if (from === to) return res.status(400).json({ success: false, message: 'Source and target currencies must be different' });
  const value = Number(amount);
  if (!Number.isFinite(value)) return res.status(400).json({ success: false, message: 'Amount must be a valid number' });
  if (value <= 0) return res.status(400).json({ success: false, message: 'Amount must be greater than zero' });

  try {
    const r = await service.convertCurrency(String(from).toUpperCase(), String(to).toUpperCase(), value);
    res.json({
      success: true,
      originalAmount: r.originalAmount.toFixed(2),
      fromCurrency: r.fromCurrency,
      toCurrency: r.toCurrency,
      finalAmount: r.finalAmount.toFixed(2),
      rates: { bob_per_brl: r.rates.bob_per_brl.toFixed(4), margin: r.rates.margin.toFixed(3), rateUsed: r.rates.rateUsed.toFixed(4) },
      timestamp: now()
    });
  } catch (error) {
    fail(res, 400, 'Conversion failed', error);
  }
}

module.exports = { getAllRates, getRate, getPairRates, convert, downloadHistory: require('./exchange.download') };
