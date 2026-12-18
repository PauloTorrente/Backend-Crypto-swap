const { P2P } = require('../conciliacion.config');
const { fill, BANK_COLORS, MARKET_COLORS, bold } = require('./estilo');

// abas BYBIT/BNB/BNBPF na numeracao do matcher, com a validacao de cada ordem ao lado
function escreverOrdens(wb, parsed, result) {
  const checks = new Map((result.validacion?.ordenes || []).map(v => [v.id, v]));
  for (const sheet of Object.keys(P2P)) {
    const sheetOrders = parsed.p2p.filter(o => o.sheet === sheet);
    if (!sheetOrders.length) continue;
    const c = P2P[sheet];
    const ws = wb.addWorksheet(sheet, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = [c.date, c.order, c.side, c.fiat, c.amount, c.price, c.usdt, c.counterparty, c.status, 'Comisión (USDT)', 'Banco', 'Validación banco', 'Mercado', 'Desvío vs mercado']
      .map(header => ({ header, width: 16 }));
    for (const o of sheetOrders) {
      const v = checks.get(o.id);
      const row = ws.getRow(o.row);
      row.values = [
        o.date, o.order, o.side, o.currency, o.amount, o.price, o.usdt, o.counterparty, o.status, o.fee ?? null,
        v?.banco ? { formula: v.banco, result: o.amount * (o.side === 'Compra' ? -1 : 1) } : null,
        v?.banco_estado ?? null,
        v?.mercado ?? null,
        v?.desvio ?? null
      ];
      row.getCell(1).numFmt = 'dd/mm/yyyy hh:mm:ss';
      row.getCell(14).numFmt = '0.00%';
      if (v) row.getCell(12).fill = fill(BANK_COLORS[v.banco_estado]);
      if (v) row.getCell(14).fill = fill(MARKET_COLORS[v.mercado_estado]);
    }
    bold(ws);
    ws.autoFilter = { from: 'A1', to: 'N1' };
  }
}

// aba P2P: ordem <-> lancamento; a ordem aponta pra aba da exchange, assim a planilha reenviada ja sabe que esta ligada
function escreverP2P(wb, result) {
  const p2p = wb.addWorksheet('P2P');
  p2p.columns = ['Orden', 'Tipo', 'Moneda fiat', 'Monto fiat (banco)', 'Monto fiat (orden)', 'Contraparte'].map(header => ({ header, width: 22 }));
  result.p2p.forEach((m, i) => {
    p2p.getRow(i + 2).values = [{ formula: m.orderRef, result: m.order.split('#')[1] }, m.side, m.currency, { formula: m.bank }, m.amount, m.contraparte];
  });
  bold(p2p);
}

module.exports = { escreverOrdens, escreverP2P };
