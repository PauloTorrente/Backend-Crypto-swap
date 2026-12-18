const { CARD } = require('./estilo');

// cartoes do topo: cada valor e formula sobre a aba Cambios e ja leva o resultado calculado
function escreverIndicadores(ws, { col, range, bankSheets, brlSheets, countAll, total, fees, byConfidence, result }) {
  // Tarifas somadas com o sinal do extrato (negativas)
  const feeSum = brlSheets.map(s => `SUMIFS(${range(s, 'D')},${range(s, 'F')},"tarifa")`).join('+') || '0';
  const txCount = bankSheets.map(s => `COUNT(${range(s, 'A')})`).join('+');
  const kpis = [
    [['Lucro total (R$)', `SUM(${col('S')})`, total.profitBrl, '#,##0.00'],
     ['Lucro total (USDT)', `SUM(${col('Q')})`, total.profitUsdt, '#,##0.00'],
     ['Resultado líquido (R$)', `A5+${feeSum}`, total.profitBrl - fees, '#,##0.00'],
     ['Câmbios', `COUNTA(${col('A')})`, result.cambios.length, '0'],
     ['Margem média', `IFERROR(SUM(${col('Q')})/SUM(${col('O')}),0)`, total.margin, '0.00%'],
     ['% preenchido automático', 'IFERROR(1-K8/I8,0)', total.txs ? 1 - total.pending / total.txs : 0, '0%']],
    [['Volume R$ recebidos (BRL→BOB)', `SUMIFS(${col('E')},${col('D')},"BRL")`, total.brlIn, '#,##0.00'],
     ['Volume R$ pagos (BOB→BRL)', `-SUMIFS(${col('G')},${col('F')},"BRL")`, total.brlOut, '#,##0.00'],
     ['Tarifas bancárias (R$)', `-(${feeSum})`, fees, '#,##0.00'],
     ['Câmbios a revisar (baixa)', `COUNTIF(${col('J')},"baixa*")`, byConfidence[2].count, '0'],
     ['Lançamentos nos extratos', txCount, total.txs, '0'],
     ['Lançamentos pendentes', countAll('Pendiente'), total.pending, '0']]
  ];

  kpis.forEach((line, li) => {
    const labelRow = 4 + li * 3;
    line.forEach(([label, formula, result, numFmt], i) => {
      const c1 = 1 + i * 2;
      ws.mergeCells(labelRow, c1, labelRow, c1 + 1);
      ws.mergeCells(labelRow + 1, c1, labelRow + 1, c1 + 1);
      const l = ws.getCell(labelRow, c1);
      l.value = label;
      l.font = { size: 9, bold: true, color: { argb: 'FF595959' } };
      const v = ws.getCell(labelRow + 1, c1);
      v.value = { formula, result };
      v.numFmt = numFmt;
      v.font = { size: 15, bold: true, color: { argb: 'FF1F4E78' } };
      for (const r of [labelRow, labelRow + 1]) {
        ws.getCell(r, c1).fill = CARD;
        ws.getCell(r, c1).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      }
    });
    ws.getRow(labelRow).height = 26;
    ws.getRow(labelRow + 1).height = 24;
  });
}

module.exports = { escreverIndicadores };
