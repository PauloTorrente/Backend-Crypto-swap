const { dayKey, dayDiff, median, nearestPoint } = require('../conciliacion.util');

// preco do USDT por moeda: historico na hora > media do dia > P2P do dia > manual > dia mais perto > padrao
function buildPrices(p2p, history, cfg) {
  const byCurrency = {};
  for (const o of p2p) {
    if (!o.price) continue;
    ((byCurrency[o.currency] ||= {})[dayKey(o.date)] ||= []).push(o.price);
  }
  const daily = {};
  for (const [cur, days] of Object.entries(byCurrency)) {
    daily[cur] = Object.fromEntries(Object.entries(days).map(([d, ps]) => [d, median(ps)]));
  }

  const historyDay = {};
  for (const [cur, points] of Object.entries(history)) {
    const days = {};
    for (const [t, p] of points) (days[dayKey(new Date(t))] ||= []).push(p);
    historyDay[cur] = Object.fromEntries(Object.entries(days).map(([d, ps]) => [d, ps.reduce((a, b) => a + b, 0) / ps.length]));
  }

  return (currency, day, time) => {
    if (currency === 'USDT') return { price: 1, source: 'USDT' };
    const points = history[currency];
    if (points?.length && time) {
      const p = nearestPoint(points, +time);
      if (Math.abs(p[0] - time) <= 3 * 3600000) return { price: p[1], source: 'histórico' };
    }
    if (historyDay[currency]?.[day]) return { price: historyDay[currency][day], source: 'histórico (média do dia)' };
    const days = daily[currency];
    if (days?.[day]) return { price: days[day], source: 'P2P do dia' };
    const manual = cfg.manualPrices[currency]?.[day];
    if (manual) return { price: manual, source: 'manual do dia' };
    // dia sem cotacao propria: usa o mais perto (P2P ou historico) ate maxPriceGapDays
    const nearestOf = (byDay, label) => {
      if (!byDay) return null;
      const nearest = Object.keys(byDay).sort((a, b) => Math.abs(dayDiff(a, day)) - Math.abs(dayDiff(b, day)) || a.localeCompare(b))[0];
      if (!nearest || Math.abs(dayDiff(nearest, day)) > cfg.maxPriceGapDays) return null;
      return { price: byDay[nearest], source: `${label} de ${nearest}`, gapDays: Math.abs(dayDiff(nearest, day)) };
    };
    const a = nearestOf(days, 'P2P');
    const b = nearestOf(historyDay[currency], 'histórico');
    const near = [a, b].filter(Boolean).sort((x, y) => x.gapDays - y.gapDays)[0];
    if (near) return { price: near.price, source: near.source };
    return cfg.prices[currency] ? { price: cfg.prices[currency], source: 'padrão' } : null;
  };
}

module.exports = { buildPrices };
