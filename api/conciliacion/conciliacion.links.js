const { BANKS, P2P } = require('./conciliacion.config');
const { cellValue: value } = require('./conciliacion.util');

// abas que ja apontam pros extratos (=PICPAY!E3+...): esses lancamentos ficam fora da sugestao
const LINKING_SHEETS = ['Cambios', 'P2P', 'GASTOS'];

// Na aba Cambios, de que lado do câmbio está cada referência
const CAMBIOS_SIDES = { 'Monto recibido': 'recibido', 'Monto entregado': 'entregado' };

function linkedRows(wb) {
  const linked = new Map(); // "PICPAY:3" ou "BYBIT:7" → { aba: 'Cambios', fila: 12, lado: 'recibido' }
  const ref = new RegExp(`(${[...Object.keys(BANKS), ...Object.keys(P2P)].join('|')})!\\$?[A-Z]+\\$?(\\d+)`, 'g');
  for (const name of LINKING_SHEETS) {
    const ws = wb.getWorksheet(name);
    if (!ws) continue;
    const sides = {};
    ws.getRow(1).eachCell((cell, col) => {
      const side = CAMBIOS_SIDES[String(value(cell) ?? '').trim()];
      if (name === 'Cambios' && side) sides[col] = side;
    });
    ws.eachRow(row =>
      row.eachCell((cell, col) => {
        const v = cell.value;
        const formula = v && typeof v === 'object' && (v.formula || v.sharedFormula);
        if (!formula) return;
        for (const [, sheet, n] of formula.matchAll(ref)) {
          const key = `${sheet}:${n}`;
          if (!linked.has(key)) linked.set(key, { aba: name, fila: row.number, lado: sides[col] || null });
        }
      })
    );
  }
  return linked;
}

module.exports = { linkedRows };
