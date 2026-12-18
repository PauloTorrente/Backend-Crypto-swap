const { nameTokens, nicknameMatches } = require('./nomes');
const { nearOrder, crossCurrencyPayment, splitPayment, estimateTimes } = require('./pagamentos');

// ordem P2P <-> lancamento de mesmo valor; primeiro os certos, depois pela hora estimada entre ancoras
function matchP2P(bank, p2p, cfg) {
  const candidates = [];
  for (const o of p2p) {
    const sign = o.side === 'Compra' ? -1 : 1;
    for (const t of bank) {
      if (t.excluded || t.currency !== o.currency || Math.sign(t.amount) !== sign) continue;
      if (Math.abs(Math.abs(t.amount) - o.amount) > 0.01) continue;
      if (!nearOrder(t, o, cfg)) continue;
      candidates.push({ o, t, nick: nicknameMatches(o.counterparty, t.tokens) });
    }
  }

  const count = key => candidates.reduce((m, c) => m.set(key(c), (m.get(key(c)) || 0) + 1), new Map());
  const perOrder = count(c => c.o.id);
  const perTx = count(c => c.t.id);

  const matches = [];
  const usedOrders = new Set();
  const record = (o, txs, how) => {
    usedOrders.add(o.id);
    for (const t of txs) {
      t.excluded = 'P2P';
      t.estDate = o.date;
    }
    matches.push({
      order: o.id,
      orderRef: `${o.sheet}!B${o.row}`,
      side: o.side,
      currency: o.currency,
      amount: o.amount,
      contraparte: o.counterparty,
      bank: txs.map(t => t.id).join('+'),
      banks: txs.map(t => t.id),
      como: how
    });
  };
  const take = list => {
    for (const c of list) {
      if (usedOrders.has(c.o.id) || c.t.excluded) continue;
      record(c.o, [c.t], c.nick ? 'valor exacto + apodo' : 'valor exacto');
    }
  };

  // a) certos
  const hours = c => Math.abs((c.t.estDate || c.t.date) - c.o.date) / 3600000;
  take(
    candidates
      .filter(c => c.t.hasTime || c.nick || (perOrder.get(c.o.id) === 1 && perTx.get(c.t.id) === 1))
      .sort((a, b) => (a.t.hasTime ? hours(a) : 0) - (b.t.hasTime ? hours(b) : 0) || b.nick - a.nick)
  );

  // b) hora estimada
  estimateTimes(bank);

  // c) o resto, pela hora estimada (sem âncora no dia: aceita na ordem do extrato)
  const rest = candidates.filter(c => !c.t.excluded && !usedOrders.has(c.o.id));
  const estHours = c => (c.t.estDate ? Math.abs(c.t.estDate - c.o.date) / 3600000 : cfg.p2pMaxHours);
  take(rest.filter(c => estHours(c) <= cfg.p2pMaxHours).sort((a, b) => estHours(a) - estHours(b) || a.t.row - b.t.row));

  // d) pago partido: 2 a 4 transferencias da mesma pessoa que somam o valor da ordem
  for (const o of p2p) {
    if (usedOrders.has(o.id)) continue;
    const split = splitPayment(o, bank, cfg);
    if (split) record(o, split, `suma de ${split.length} transferencias`);
  }

  // e) pago na outra moeda: mesma pessoa, mesmo dia, valor convertido dentro de 4%
  if (cfg.priceOf) {
    for (const o of p2p) {
      if (usedOrders.has(o.id)) continue;
      const txs = crossCurrencyPayment(o, bank, cfg);
      if (txs) record(o, txs, txs.length > 1 ? `pagado en ${txs[0].currency} (suma de ${txs.length})` : `pagado en ${txs[0].currency}`);
    }
  }

  return matches;
}

const anyOf = words => new RegExp(words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i');

function markExcluded(bank, p2p, linked, cfg) {
  const own = anyOf(cfg.ownNames);
  const ignore = anyOf(cfg.ignore);

  for (const t of bank) {
    const link = cfg.useLinked && linked.get(`${t.sheet}:${t.row}`);
    if (link) t.excluded = `planilha:${link.aba}`;
    else if (/tarifa/i.test(t.type)) t.excluded = 'tarifa';
    else if (own.test(t.counterparty)) t.excluded = 'conta própria';
    else if ((!t.tokens.length && !t.anonymous) || ignore.test(`${t.type} ${t.counterparty}`)) t.excluded = 'comércio/sem nome';
  }

  // Ordens que a planilha já ligou a algum lançamento não procuram outro
  const openOrders = cfg.useLinked ? p2p.filter(o => !linked.has(`${o.sheet}:${o.row}`)) : p2p;
  // Pix de ordem P2P da GOWD nao tem nome: liga pelo valor e o que sobrar fica como P2P
  for (const t of bank) if (!t.excluded && /\bP2P\b/.test(t.type)) t.tokens = nameTokens(t.counterparty);
  const p2pMatches = matchP2P(bank, openOrders, cfg);
  for (const t of bank) if (!t.excluded && /\bP2P\b/.test(t.type)) t.excluded = 'P2P (descrição)';

  // espelho entre contas proprias: mesmo valor com sinal trocado no mesmo minuto (so com hora)
  const rest = bank.filter(t => !t.excluded && t.hasTime);
  for (const a of rest) {
    if (a.excluded || a.amount >= 0) continue;
    const b = rest.find(
      b =>
        !b.excluded &&
        b.sheet !== a.sheet &&
        b.currency === a.currency &&
        Math.abs(b.amount + a.amount) < 0.005 &&
        Math.abs(a.date - b.date) <= 10 * 60000
    );
    if (b) a.excluded = b.excluded = 'conta própria';
  }

  return p2pMatches;
}

module.exports = { markExcluded };
