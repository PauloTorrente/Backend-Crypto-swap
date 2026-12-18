const { dayKey, dayDiff } = require('../conciliacion.util');
const { nameTokens, nicknameMatches } = require('./nomes');

// lancamento perto da ordem: com hora ate p2pMaxHours, sem hora no mesmo dia (ou no seguinte se a ordem foi de noite)
function nearOrder(t, o, cfg) {
  if (t.hasTime) return Math.abs(t.date - o.date) / 3600000 <= cfg.p2pMaxHours;
  const days = dayDiff(dayKey(o.date), dayKey(t.date));
  return days === 0 || (days === 1 && o.date.getUTCHours() >= cfg.lateHour);
}

function crossCurrencyPayment(o, bank, cfg) {
  const sign = o.side === 'Compra' ? -1 : 1;
  const orderTokens = nameTokens(o.counterparty.replace(/([a-z])([A-Z])/g, '$1 $2'));
  const sameName = t => nicknameMatches(o.counterparty, t.tokens) || orderTokens.filter(x => t.tokens.includes(x)).length >= 2;
  const day = dayKey(o.date);
  const groups = new Map();
  for (const t of bank) {
    if (t.excluded || t.currency === o.currency || Math.sign(t.amount) !== sign || !t.tokens.length) continue;
    if (!nearOrder(t, o, cfg) || !sameName(t)) continue;
    // Só soma Pix da mesma pessoa
    const key = `${t.sheet}|${t.currency}|${[...t.tokens].sort().join(' ')}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  let best = null;
  for (const txs of groups.values()) {
    const pOrder = cfg.priceOf(o.currency, day, o.date);
    const pBank = cfg.priceOf(txs[0].currency, day, o.date);
    if (!pOrder || !pBank) continue;
    const expected = (o.amount / pOrder.price) * pBank.price;
    txs.sort((a, b) => a.date - b.date || a.row - b.row);
    for (let i = 0; i < txs.length; i++) {
      let sum = 0;
      for (let j = i; j < Math.min(txs.length, i + 4); j++) {
        sum += Math.abs(txs[j].amount);
        const off = Math.abs(sum - expected) / expected;
        if (off <= 0.04 && (!best || off < best.off)) best = { part: txs.slice(i, j + 1), off };
        if (sum > expected * 1.04) break;
      }
    }
  }
  return best?.part || null;
}

function splitPayment(o, bank, cfg) {
  const sign = o.side === 'Compra' ? -1 : 1;
  const near = t => nearOrder(t, o, cfg);
  const groups = new Map();
  for (const t of bank) {
    if (t.excluded || t.currency !== o.currency || Math.sign(t.amount) !== sign || !t.tokens.length || !near(t)) continue;
    if (Math.abs(t.amount) >= o.amount) continue;
    const key = `${t.sheet}|${[...t.tokens].sort().join(' ')}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  let best = null;
  for (const txs of groups.values()) {
    txs.sort((a, b) => a.date - b.date || a.row - b.row);
    // Transferências seguidas (em sequência no extrato), como acontece quando o valor é partido
    for (let i = 0; i < txs.length; i++) {
      let sum = 0;
      for (let j = i; j < Math.min(txs.length, i + 4); j++) {
        sum += Math.abs(txs[j].amount);
        if (j > i && Math.abs(sum - o.amount) <= 0.01) {
          const part = txs.slice(i, j + 1);
          // Sem hora (FIDU/PICPAY), só linhas vizinhas no extrato: 50 + 50 longe uma da outra é coincidência
          if (!part[0].hasTime && part.at(-1).row - part[0].row > part.length + 1) continue;
          const gap = Math.abs((part[0].hasTime ? part[0].date : o.date) - o.date);
          if (!best || gap < best.gap) best = { part, gap };
        }
        if (sum > o.amount + 0.01) break;
      }
    }
  }
  return best?.part || null;
}

// Hora aproximada das linhas sem hora, interpolando entre as âncoras P2P do mesmo extrato e dia
function estimateTimes(bank) {
  const byDay = new Map();
  for (const t of bank) {
    if (t.hasTime) continue;
    const key = `${t.sheet}|${dayKey(t.date)}`;
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(t);
  }
  for (const rows of byDay.values()) {
    rows.sort((a, b) => a.row - b.row);
    const anchors = rows.filter(t => t.excluded === 'P2P' && t.estDate);
    if (!anchors.length) continue;
    for (const t of rows) {
      if (t.excluded === 'P2P') continue;
      const prev = anchors.filter(a => a.row < t.row).at(-1);
      const next = anchors.find(a => a.row > t.row);
      if (prev && next) {
        const f = (t.row - prev.row) / (next.row - prev.row);
        t.estDate = new Date(+prev.estDate + f * (next.estDate - prev.estDate));
      } else {
        t.estDate = (prev || next).estDate;
      }
    }
  }
}

module.exports = { nearOrder, crossCurrencyPayment, splitPayment, estimateTimes };
