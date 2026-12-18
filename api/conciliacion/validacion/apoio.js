const { BANKS } = require('../conciliacion.config');
const { dayKey, median, nearestPoint } = require('../conciliacion.util');

// Dias cobertos por cada aba de extrato: do primeiro ao último lançamento
function coverage(bank) {
  const range = {};
  for (const t of bank) {
    const d = dayKey(t.date);
    const r = (range[t.sheet] ||= { from: d, to: d });
    if (d < r.from) r.from = d;
    if (d > r.to) r.to = d;
  }
  // Abas da moeda sem dados no dia (ex.: BRL no dia 15 sem o extrato da FIDU)
  return (currency, day) =>
    Object.entries(BANKS)
      .filter(([, cfg]) => cfg.currency === currency)
      .map(([sheet]) => sheet)
      .filter(sheet => !range[sheet] || day < range[sheet].from || day > range[sheet].to);
}

// Cotação de mercado no instante da ordem
function marketPrice(market, ownMedian, cfg) {
  return o => {
    const points = market[o.currency]?.[o.side === 'Compra' ? 'buy' : 'sell'];
    if (points?.length) {
      const p = nearestPoint(points, +o.date);
      const minutes = Math.abs(p[0] - o.date) / 60000;
      if (minutes <= cfg.marketMaxMinutes) return { price: p[1], source: 'mercado', tolerance: cfg.marketTolerance };
    }
    const own = ownMedian(o);
    return own ? { ...own, tolerance: cfg.ownTolerance } : null;
  };
}

// casamentos ordem -> lancamentos: os do matcher e os que a aba P2P da planilha ja tinha
function ligacoesPorOrdem(result, bank, p2p, linked, useLinked) {
  const byOrder = new Map(result.p2p.map(m => [m.order, { banks: m.banks || [m.bank], como: m.como || 'valor exacto' }]));
  if (useLinked) {
    const bankByFila = new Map();
    for (const t of bank) {
      const link = linked.get(`${t.sheet}:${t.row}`);
      if (link?.aba === 'P2P') bankByFila.set(link.fila, [...(bankByFila.get(link.fila) || []), t.id]);
    }
    for (const o of p2p) {
      const link = linked.get(`${o.sheet}:${o.row}`);
      if (link?.aba === 'P2P' && !byOrder.has(o.id)) {
        byOrder.set(o.id, { banks: bankByFila.get(link.fila) || [], como: `planilla (P2P fila ${link.fila})` });
      }
    }
  }
  return byOrder;
}

// mediana das outras ordens da mesma moeda e lado em +-2 h, ou do dia se perto tiver menos de 3
function medianaPropria(done, cfg) {
  const groups = new Map();
  for (const o of done) {
    const key = `${o.currency}|${o.side}|${dayKey(o.date)}`;
    groups.set(key, [...(groups.get(key) || []), o]);
  }
  return o => {
    const others = (groups.get(`${o.currency}|${o.side}|${dayKey(o.date)}`) || []).filter(x => x !== o && x.price);
    const near = others.filter(x => Math.abs(x.date - o.date) <= cfg.ownWindowHours * 3600000);
    if (near.length >= 3) return { price: median(near.map(x => x.price)), source: `mediana de las órdenes ±${cfg.ownWindowHours} h` };
    if (others.length >= 3) return { price: median(others.map(x => x.price)), source: 'mediana de las órdenes del día' };
    return null;
  };
}

module.exports = { coverage, marketPrice, ligacoesPorOrdem, medianaPropria };
