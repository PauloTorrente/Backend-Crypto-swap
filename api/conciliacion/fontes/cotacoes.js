// Preço de referência de uma moeda num instante = média de compra/venda de todas as corretoras
const midPrice = sources => {
  const values = (sources || []).flatMap(s => [parseFloat(s.buy), parseFloat(s.sell)]).filter(Number.isFinite);
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
};

// [{ time (hora local guardada como UTC), prices: { BRL: [...], BOB: [...] } }] → { BRL: [[t, preço]], BOB: [...] }
function historyFromSnapshots(snapshots) {
  const history = {};
  for (const s of snapshots) {
    for (const [currency, sources] of Object.entries(s.prices || {})) {
      const p = midPrice(sources);
      if (p) (history[currency] ||= []).push([+s.time, p]);
    }
  }
  for (const points of Object.values(history)) points.sort((a, b) => a[0] - b[0]);
  return history;
}

// mesmo historico separando compra (ask) e venda (bid), e o mercado contra o qual o P2P e comparado
function sideHistoryFromSnapshots(snapshots) {
  const history = {};
  const avg = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  for (const s of snapshots) {
    for (const [currency, sources] of Object.entries(s.prices || {})) {
      for (const side of ['buy', 'sell']) {
        const p = avg((sources || []).map(x => parseFloat(x[side])).filter(Number.isFinite));
        if (p) (((history[currency] ||= {})[side]) ||= []).push([+s.time, p]);
      }
    }
  }
  for (const sides of Object.values(history)) for (const points of Object.values(sides)) points.sort((a, b) => a[0] - b[0]);
  return history;
}

// Linha do .txt: "[12/10/2026, 09:25:28] BRL: binance 5.0230/5.0229, bybit 5.0255/5.0170 | BOB: ..."
function readQuotesTxt(text) {
  const snapshots = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\[(\d{2})\/(\d{2})\/(\d{4}), (\d{2}):(\d{2}):(\d{2})\] (.*)$/);
    if (!m) continue;
    const prices = {};
    for (const part of m[7].split('|')) {
      const [currency, list] = part.split(':').map(s => s.trim());
      if (!list || list === '-') continue;
      prices[currency] = list.split(',').map(s => {
        const [exchange, pair] = s.trim().split(' ');
        const [buy, sell] = pair.split('/');
        return { exchange, buy, sell };
      });
    }
    snapshots.push({ time: new Date(Date.UTC(+m[3], m[2] - 1, +m[1], +m[4], +m[5], +m[6])), prices });
  }
  return snapshots;
}

module.exports = { historyFromSnapshots, sideHistoryFromSnapshots, readQuotesTxt };
