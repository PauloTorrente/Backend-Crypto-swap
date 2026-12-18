// aba "Resumo": indicadores, tabela diaria, destino dos lancamentos, confianca, clientes e graficos
const { BANKS } = require('./conciliacion.config');
const { MONTHS, headerCell, styleHeader } = require('./resumo/estilo');
const { numeros } = require('./resumo/numeros');
const { escreverIndicadores } = require('./resumo/indicadores');
const { escreverDiario } = require('./resumo/diario');
const { graficos } = require('./resumo/graficos');

// use: Map id do lançamento → texto da coluna "Uso"
function writeResumo(ws, parsed, result, use) {
  const nCambios = Math.max(result.cambios.length, 1);
  const last = nCambios + 1;
  const col = letter => `Cambios!$${letter}$2:$${letter}$${last}`;

  const sheetRows = {};
  for (const t of parsed.bank) sheetRows[t.sheet] = Math.max(sheetRows[t.sheet] || 1, t.row);
  const bankSheets = Object.keys(BANKS).filter(s => sheetRows[s]);
  const brlSheets = bankSheets.filter(s => BANKS[s].currency === 'BRL');
  const range = (sheet, letter) => `${sheet}!$${letter}$2:$${letter}$${sheetRows[sheet]}`;
  const countAll = pattern => bankSheets.map(s => `COUNTIF(${range(s, 'F')},"${pattern}")`).join('+') || '0';
  const n = numeros(parsed, result, use);
  const { days, total, byConfidence, destinations, clients } = n;

  const monthCount = days.reduce((m, d) => m.set(d.slice(0, 7), (m.get(d.slice(0, 7)) || 0) + 1), new Map());
  const [mainMonth] = [...monthCount].sort((a, b) => b[1] - a[1])[0] || ['—'];
  const [year, month] = mainMonth.split('-');
  const fmtDay = d => d.split('-').reverse().join('/');

  ws.columns = [12, 10, 13, 14, 15, 15, 15, 10, 12, 11, 12, 11].map(width => ({ width }));
  ws.getCell('A1').value = `RESUMO — ${MONTHS[+month - 1] || ''} ${year || ''} — conciliação automática`;
  ws.getCell('A1').font = { size: 16, bold: true, color: { argb: 'FF1F4E78' } };
  ws.getCell('A2').value = `Período: ${fmtDay(days[0] || '')} – ${fmtDay(days.at(-1) || '')} · ${result.cambios.length} câmbios montados automaticamente · gerado em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/La_Paz' })}`;
  ws.getCell('A2').font = { italic: true, color: { argb: 'FF595959' } };

  escreverIndicadores(ws, { col, range, bankSheets, brlSheets, countAll, result, ...n });
  const { headRow, first, lastDay, totalRow, headers } = escreverDiario(ws, { col, range, bankSheets, result, ...n });

  let r = totalRow + 3;
  ws.getCell(r - 1, 1).value = 'Para onde foi cada lançamento dos extratos';
  ws.getCell(r - 1, 1).font = { bold: true, size: 12 };
  styleHeader(ws.getRow(r), ['Destino', '', 'Lançamentos', '%']);
  const destFirst = r + 1;
  destinations.forEach((d, i) => {
    const row = destFirst + i;
    ws.getCell(row, 1).value = d.label;
    ws.getCell(row, 3).value = { formula: countAll(d.pattern), result: d.count };
    ws.getCell(row, 4).value = { formula: `IFERROR(C${row}/SUM($C$${destFirst}:$C$${destFirst + destinations.length - 1}),0)`, result: d.count / total.txs };
    ws.getCell(row, 4).numFmt = '0%';
  });
  const destLast = destFirst + destinations.length - 1;

  ws.getCell(r - 1, 6).value = 'Confiança dos câmbios automáticos';
  ws.getCell(r - 1, 6).font = { bold: true, size: 12 };
  ['Confiança', 'Câmbios', 'Lucro R$'].forEach((h, i) => headerCell(ws.getCell(r, 6 + i), h));
  const notes = { alta: 'nome igual nos dois extratos', media: 'sobrenome ou valor/hora únicos', baixa: 'revisar antes de fechar o mês' };
  byConfidence.forEach((b, i) => {
    const row = r + 1 + i;
    ws.getCell(row, 6).value = b.level;
    ws.getCell(row, 7).value = { formula: `COUNTIF(${col('J')},"${b.level}*")`, result: b.count };
    ws.getCell(row, 8).value = { formula: `SUMIFS(${col('S')},${col('J')},"${b.level}*")`, result: b.profitBrl };
    ws.getCell(row, 8).numFmt = '#,##0.00';
    ws.getCell(row, 9).value = notes[b.level];
    ws.getCell(row, 9).font = { italic: true, color: { argb: 'FF7F7F7F' } };
    ws.getCell(row, 6).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: { alta: 'FFD9F2D9', media: 'FFFFF4CC', baixa: 'FFF8D7DA' }[b.level] } };
  });

  r = Math.max(destLast, r + 3) + 3;
  ws.getCell(r - 1, 1).value = 'Principais clientes (por lucro)';
  ws.getCell(r - 1, 1).font = { bold: true, size: 12 };
  styleHeader(ws.getRow(r), ['Cliente', '', '', 'Câmbios', 'Lucro R$', 'Lucro USDT']);
  clients.forEach((c, i) => {
    const row = r + 1 + i;
    ws.mergeCells(row, 1, row, 3);
    ws.getCell(row, 1).value = c.name;
    const name = `"${c.name.replace(/"/g, '""')}"`;
    ws.getCell(row, 4).value = { formula: `COUNTIF(${col('C')},${name})`, result: c.count };
    ws.getCell(row, 5).value = { formula: `SUMIFS(${col('S')},${col('C')},${name})`, result: c.profitBrl };
    ws.getCell(row, 6).value = { formula: `SUMIFS(${col('Q')},${col('C')},${name})`, result: c.profitUsdt };
    ws.getCell(row, 5).numFmt = ws.getCell(row, 6).numFmt = '#,##0.00';
  });
  const notesRow = r + clients.length + 3;
  ws.getCell(notesRow, 1).value =
    'Câmbios montados pelo backend a partir dos extratos. Confiança baixa = conferir na aba Cambios (coluna Nota diz o motivo). ' +
    'Pendentes = lançamentos sem câmbio, P2P ou tarifa: estão na aba Pendientes.';
  ws.getCell(notesRow, 1).font = { italic: true, size: 9, color: { argb: 'FF7F7F7F' } };

  ws.views = [{ showGridLines: false }];
  return graficos({ headRow, first, lastDay, headers, daily: n.daily, destFirst, destLast, destinations });
}

module.exports = { writeResumo };
