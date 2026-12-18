const { CARD, styleHeader, numberFormats } = require('./estilo');

const utcDay = key => new Date(`${key}T00:00:00Z`);

function escreverDiario(ws, { col, range, bankSheets, daily, total, result }) {
  const headRow = 11;
  const first = headRow + 1;
  const lastDay = headRow + daily.length;
  ws.getCell(headRow - 1, 1).value = 'Por dia — LUCRO = ganho do câmbio, VOLUME = reais movimentados';
  ws.getCell(headRow - 1, 1).font = { bold: true, size: 12 };
  const headers = ['Data', 'Câmbios', 'Lucro USDT', 'Lucro R$', 'Lucro acumulado R$', 'Volume R$ recebidos', 'Volume R$ pagos', 'Margem', 'Lançamentos', 'Pendentes', '% automático', 'Taxa Bs/R$'];
  styleHeader(ws.getRow(headRow), headers);

  const between = (s, r) => `${range(s, 'A')},">="&$A${r},${range(s, 'A')},"<"&($A${r}+1)`;
  daily.forEach((d, i) => {
    const r = first + i;
    const onDay = `${col('B')},$A${r}`;
    ws.getRow(r).values = [
      utcDay(d.day),
      { formula: `COUNTIFS(${onDay})`, result: d.count },
      { formula: `SUMIFS(${col('Q')},${onDay})`, result: d.profitUsdt },
      { formula: `SUMIFS(${col('S')},${onDay})`, result: d.profitBrl },
      { formula: `SUM($D$${first}:$D${r})`, result: d.cumulative },
      { formula: `SUMIFS(${col('E')},${onDay},${col('D')},"BRL")`, result: d.brlIn },
      { formula: `-SUMIFS(${col('G')},${onDay},${col('F')},"BRL")`, result: d.brlOut },
      { formula: `IFERROR(SUMIFS(${col('Q')},${onDay})/SUMIFS(${col('O')},${onDay}),0)`, result: d.margin },
      { formula: bankSheets.map(s => `COUNTIFS(${between(s, r)})`).join('+'), result: d.txs },
      { formula: bankSheets.map(s => `COUNTIFS(${between(s, r)},${range(s, 'F')},"Pendiente")`).join('+'), result: d.pending },
      { formula: `IFERROR(1-J${r}/I${r},0)`, result: d.auto },
      d.rate === null ? null : Math.round(d.rate * 1e4) / 1e4
    ];
    numberFormats(ws.getRow(r), { 1: 'dd/mm/yyyy', 3: '#,##0.00', 4: '#,##0.00', 5: '#,##0.00', 6: '#,##0.00', 7: '#,##0.00', 8: '0.00%', 11: '0%', 12: '0.0000' });
    if (i % 2) ws.getRow(r).eachCell(c => (c.fill = CARD));
  });
  const totalRow = lastDay + 1;
  ws.getRow(totalRow).values = [
    'TOTAL',
    { formula: `SUM(B${first}:B${lastDay})`, result: result.cambios.length },
    { formula: `SUM(C${first}:C${lastDay})`, result: total.profitUsdt },
    { formula: `SUM(D${first}:D${lastDay})`, result: total.profitBrl },
    null,
    { formula: `SUM(F${first}:F${lastDay})`, result: total.brlIn },
    { formula: `SUM(G${first}:G${lastDay})`, result: total.brlOut },
    { formula: `IFERROR(C${totalRow}/SUMIFS(${col('O')},${col('B')},">="&A${first},${col('B')},"<="&A${lastDay}),0)`, result: total.margin },
    { formula: `SUM(I${first}:I${lastDay})`, result: total.txs },
    { formula: `SUM(J${first}:J${lastDay})`, result: total.pending },
    { formula: `IFERROR(1-J${totalRow}/I${totalRow},0)`, result: total.txs ? 1 - total.pending / total.txs : 0 }
  ];
  ws.getRow(totalRow).font = { bold: true };
  numberFormats(ws.getRow(totalRow), { 3: '#,##0.00', 4: '#,##0.00', 6: '#,##0.00', 7: '#,##0.00', 8: '0.00%', 11: '0%' });
  ws.getRow(totalRow).eachCell(c => (c.border = { top: { style: 'thin' } }));
  return { headRow, first, lastDay, totalRow, headers };
}

module.exports = { escreverDiario };
