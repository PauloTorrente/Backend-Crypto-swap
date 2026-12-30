// resumo do lucro do dia: manda sozinho antes da meia noite (DAILY_REPORT_TIME, padrao 23:59) e no /hoje
const { Op } = require('sequelize');
const Cambio = require('../../api/cambios/cambios.model');
const { withProfit } = require('../../api/cambios/cambios.service');
const { PixOrder } = require('./pix');
const fmt = require('./format');
const { broadcast } = require('./bot');
const painel = require('./painel');

const TZ_OFFSET_MS = 4 * 3600000; // campo grande e utc-4 o ano todo
const REPORT_TIME = process.env.DAILY_REPORT_TIME || '23:59';
let lastSent = null;

// meia noite de campo grande do dia de "at", em utc
function dayStart(at = new Date()) {
  const local = new Date(at.getTime() - TZ_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + TZ_OFFSET_MS);
}

async function dayTotals(at = new Date()) {
  const from = dayStart(at);
  const to = new Date(from.getTime() + 24 * 3600000);
  const where = { created_at: { [Op.gte]: from, [Op.lt]: to } };
  const rows = (await Cambio.findAll({ where, order: [['id', 'ASC']] })).map(withProfit);
  const done = rows.filter((r) => r.profit_usdt !== null);
  const sum = (list, key) => list.reduce((s, r) => s + (Number(r[key]) || 0), 0);
  const pix = await PixOrder.findAll({
    where: { status: 'SENT', createdAt: { [Op.gte]: from, [Op.lt]: to } },
    attributes: ['amount'],
  }).catch(() => []);
  return {
    day: from,
    count: rows.length,
    pending: rows.length - done.length,
    profitBrl: sum(done, 'profit_brl'),
    profitUsdt: sum(done, 'profit_usdt'),
    bob: sum(rows.filter((r) => r.currency_received === 'BOB'), 'amount_received'),
    brl: sum(rows.filter((r) => r.currency_received === 'BRL'), 'amount_received'),
    best: done.reduce((b, r) => (!b || r.profit_brl > b.profit_brl ? r : b), null),
    worst: done.reduce((w, r) => (!w || r.profit_brl < w.profit_brl ? r : w), null),
    losses: done.filter((r) => r.profit_usdt < 0).length,
    pixCount: pix.length,
    pixTotal: sum(pix, 'amount'),
  };
}

async function sendDaily(at = new Date()) {
  try {
    const t = await dayTotals(at);
    const texto = fmt.dailyReport(t, true);
    if (!t.count) await broadcast(texto);
    else await painel.todos((telas) => telas.dia(t, true), { texto, legenda: fmt.dailyLegenda(t, true), nome: 'fechamento.png' });
    console.log('Resumo diario enviado');
  } catch (err) {
    console.error('Resumo diario falhou:', err.message);
  }
}

// quantos ms faltam pro proximo horario do resumo em campo grande
function msUntilNext(now = Date.now()) {
  const [h, m] = REPORT_TIME.split(':').map(Number);
  let next = dayStart(new Date(now)).getTime() + (h * 60 + m) * 60000;
  if (next <= now) next += 24 * 3600000;
  return next - now;
}

function scheduleDaily() {
  setTimeout(async () => {
    const key = dayStart().toISOString();
    if (lastSent !== key) { // evita mandar 2x no mesmo dia
      lastSent = key;
      await sendDaily();
    }
    scheduleDaily();
  }, msUntilNext());
}

module.exports = { dayTotals, sendDaily, scheduleDaily, msUntilNext, dayStart };
