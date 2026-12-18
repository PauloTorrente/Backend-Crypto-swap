const { dayKey, round } = require('../conciliacion.util');

function buildLegs(txs, cfg) {
  const clusters = new Map();
  for (const t of txs) {
    const key = t.anonymous ? t.id : [t.sheet, dayKey(t.date), Math.sign(t.amount), [...t.tokens].sort().join(' ') || t.counterparty].join('|');
    if (!clusters.has(key)) clusters.set(key, []);
    clusters.get(key).push(t);
  }

  const legs = [];
  for (const items of clusters.values()) {
    items.sort((a, b) => a.date - b.date || a.row - b.row);
    for (let i = 0; i < items.length; i++) {
      for (let j = i; j < Math.min(items.length, i + cfg.maxLegItems); j++) {
        const part = items.slice(i, j + 1);
        if (part[0].hasTime && (part.at(-1).date - part[0].date) / 3600000 > cfg.maxLegSpanHours) break;
        legs.push({
          txs: part,
          ids: part.map(t => t.id),
          currency: part[0].currency,
          amount: round(part.reduce((s, t) => s + t.amount, 0)),
          date: part[0].date,
          day: dayKey(part[0].date),
          // Hora real (ECOPF/ECOPJ) ou estimada pelas âncoras P2P (FIDU/PICPAY)
          time: part[0].hasTime ? part[0].date : part[0].estDate || null,
          tokens: part[0].tokens,
          counterparty: part[0].counterparty
        });
      }
    }
  }
  return legs;
}

// Uma perna fixa por linha da aba Cambios que tem só um dos lados ligado ao extrato
function partialLegs(txs, linked) {
  const byRow = new Map();
  for (const t of txs) {
    const link = linked.get(`${t.sheet}:${t.row}`);
    if (!link || link.aba !== 'Cambios' || !link.lado) continue;
    if (!byRow.has(link.fila)) byRow.set(link.fila, { recibido: [], entregado: [] });
    byRow.get(link.fila)[link.lado].push(t);
  }

  const legs = [];
  for (const [fila, sides] of byRow) {
    const [have, missing] = sides.recibido.length ? ['recibido', 'entregado'] : ['entregado', 'recibido'];
    if (sides[missing].length) continue; // os dois lados já estão ligados
    const part = sides[have].sort((a, b) => a.date - b.date || a.row - b.row);
    legs.push({
      fila,
      falta: missing,
      txs: part,
      ids: part.map(t => t.id),
      currency: part[0].currency,
      amount: round(part.reduce((s, t) => s + t.amount, 0)),
      date: part[0].date,
      day: dayKey(part[0].date),
      time: part[0].hasTime ? part[0].date : part[0].estDate || null,
      tokens: part[0].tokens,
      counterparty: part[0].counterparty
    });
  }
  return legs;
}

module.exports = { buildLegs, partialLegs };
