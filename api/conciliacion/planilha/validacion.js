const { fill, RED, BANK_COLORS, MARKET_COLORS } = require('./estilo');

// aba "Validacion P2P": resumo em cima, uma linha por ordem e no fim as canceladas com valor no banco
const VALIDATION_HEADER_ROW = 9;
function writeValidacion(ws, v) {
  const r = v.resumen;
  const lines = [
    ['Validación de las órdenes P2P', null],
    ['Órdenes completadas', r.ordenes],
    ['Banco ↔ exchange', Object.entries(r.banco).map(([k, n]) => `${k}: ${n}`).join(' · ')],
    ['Exchange ↔ mercado', ['OK', 'Desfavorable', 'Revisar (muy distinto)', 'Sin cotización'].filter(k => r.mercado[k]).map(k => `${k}: ${r.mercado[k]}`).join(' · ')],
    ['Referencia de precio', `cotización de mercado en la hora: ${r.mercado.contra_mercado} · mediana de las propias órdenes: ${r.mercado.contra_mediana}`],
    ['Costo frente al mercado (USDT)', r.mercado.costo_desfavorable_usdt],
    ['Canceladas con movimiento en banco', r.canceladas_con_movimiento]
  ];
  lines.forEach(([label, value], i) => {
    const row = ws.getRow(i + 1);
    row.values = [label, value];
    row.getCell(1).font = { bold: true, size: i ? 11 : 14 };
  });

  const headers = [
    ['Orden', 22], ['Exchange', 10], ['Fecha', 18], ['Tipo', 8], ['Moneda', 8], ['Monto fiat', 13], ['Precio', 9],
    ['USDT', 11], ['Contraparte', 22], ['Banco', 26], ['Validación banco', 22], ['Detalle', 44],
    ['Precio mercado', 11], ['Referencia', 26], ['Desvío', 9], ['Costo USDT', 11], ['Validación mercado', 20]
  ];
  headers.forEach(([, width], i) => (ws.getColumn(i + 1).width = width));
  const header = ws.getRow(VALIDATION_HEADER_ROW);
  header.values = headers.map(([h]) => h);
  header.font = { bold: true };

  // Primeiro o que precisa de atenção
  const order = { 'Sin movimiento en banco': 0, 'Falta extracto': 2, 'Otra moneda': 3, Conciliada: 4 };
  const rank = o => order[o.banco_estado] - (o.mercado_estado === 'Desfavorable' ? 1 : 0);
  const rows = [...v.ordenes].sort((a, b) => rank(a) - rank(b) || a.fecha.localeCompare(b.fecha));
  rows.forEach((o, i) => {
    const row = ws.getRow(VALIDATION_HEADER_ROW + 1 + i);
    row.values = [
      { formula: o.ref, result: o.orden }, o.exchange, new Date(o.fecha), o.tipo, o.moneda, o.monto, o.precio, o.usdt, o.contraparte,
      o.banco ? { formula: o.banco, result: o.monto * (o.tipo === 'Compra' ? -1 : 1) } : null,
      o.banco_estado, o.banco_detalle, o.mercado, o.mercado_fuente, o.desvio, o.costo_usdt, o.mercado_estado
    ];
    row.getCell(3).numFmt = 'dd/mm/yyyy hh:mm';
    row.getCell(6).numFmt = '#,##0.00';
    row.getCell(10).numFmt = '#,##0.00';
    row.getCell(15).numFmt = '0.00%';
    row.getCell(11).fill = fill(BANK_COLORS[o.banco_estado]);
    row.getCell(17).fill = fill(MARKET_COLORS[o.mercado_estado]);
  });
  const lastRow = VALIDATION_HEADER_ROW + rows.length;
  ws.autoFilter = { from: { row: VALIDATION_HEADER_ROW, column: 1 }, to: { row: lastRow, column: headers.length } };

  if (!v.canceladas.length) return;
  const start = lastRow + 3;
  ws.getRow(start).values = ['Órdenes canceladas con el valor en el banco (revisar: el dinero se movió aunque la orden se canceló)'];
  ws.getRow(start).font = { bold: true, color: { argb: 'FFC0504D' } };
  const cHeader = ws.getRow(start + 1);
  cHeader.values = ['Orden', 'Exchange', 'Fecha', 'Tipo', 'Moneda', 'Monto fiat', 'Estado', null, 'Contraparte', 'Banco', 'Nombre en el banco'];
  cHeader.font = { bold: true };
  v.canceladas.forEach((o, i) => {
    const row = ws.getRow(start + 2 + i);
    row.values = [
      { formula: o.ref, result: o.orden }, o.exchange, new Date(o.fecha), o.tipo, o.moneda, o.monto, o.estado, null, o.contraparte,
      { formula: o.banco, result: o.monto * (o.tipo === 'Compra' ? -1 : 1) }, o.banco_contraparte
    ];
    row.getCell(3).numFmt = 'dd/mm/yyyy hh:mm';
    row.getCell(7).fill = fill(RED);
  });
}

module.exports = { writeValidacion, VALIDATION_HEADER_ROW };
