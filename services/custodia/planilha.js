// excel da custodia: aba Custodia (agora, com formulas) e aba Historico (fechamento de cada dia)
const ExcelJS = require('exceljs');

const NAVY = 'FF0A2540';
const TEAL = 'FF00C9A7';
const CINZA = 'FFF3F6F9';
const NUM = '#,##0.00';
const PCT = '0.0%';

function cabecalho(ws, titulos) {
  const r = ws.addRow(titulos);
  r.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    c.border = { bottom: { style: 'medium', color: { argb: TEAL } } };
  });
  r.height = 30;
}

const zebra = (row, i) => { if (i % 2) row.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CINZA } }; }); };
const quando = (d) => new Date(new Date(d).getTime() - 4 * 3600000).toISOString().slice(0, 16).replace('T', ' ');

function abaCustodia(wb, c) {
  const ws = wb.addWorksheet('Custódia', { views: [{ state: 'frozen', ySplit: 3 }] });
  ws.columns = [28, 8, 16, 14, 18, 11, 22, 18].map((width) => ({ width }));
  ws.addRow([`Custódia em USDT · ${quando(c.em)} (hora da Bolívia)`]).font = { bold: true, size: 14, color: { argb: NAVY } };
  ws.addRow(['Equivalente = Saldo ÷ Preço de 1 USDT. Mude o preço e o Excel recalcula.']).font = { italic: true, color: { argb: 'FF5B6B7F' } };
  cabecalho(ws, ['Conta', 'Moeda', 'Saldo', 'Preço 1 USDT', 'Equivalente USDT', '% do total', 'Origem', 'Obs.']);
  const ini = 4;
  const fim = ini + c.linhas.length - 1;
  c.linhas.forEach((l, i) => {
    const r = ini + i;
    const row = ws.addRow([
      l.conta, l.moeda, l.saldo, l.preco,
      { formula: `IF(AND(ISNUMBER(C${r}),D${r}>0),C${r}/D${r},"")`, result: l.usdt ?? '' },
      { formula: `IF(ISNUMBER(E${r}),E${r}/$E$${fim + 1},"")`, result: l.pct ?? '' },
      l.origem, l.erro ? `erro: ${l.erro}`.slice(0, 120) : '',
    ]);
    row.getCell(3).numFmt = NUM; row.getCell(4).numFmt = '0.0000'; row.getCell(5).numFmt = NUM; row.getCell(6).numFmt = PCT;
    zebra(row, i);
  });
  const tot = ws.addRow(['TOTAL', '', '', '', { formula: `SUM(E${ini}:E${fim})`, result: c.total }, { formula: `SUM(F${ini}:F${fim})`, result: 1 }]);
  tot.font = { bold: true };
  tot.getCell(5).numFmt = NUM; tot.getCell(6).numFmt = PCT;
  tot.eachCell((x) => { x.border = { top: { style: 'medium', color: { argb: NAVY } } }; });
  ws.addRow([]);
  const rb = ws.addRow(['Total em reais', '', '', c.preco.BRL, { formula: `E${fim + 1}*D${fim + 3}`, result: c.totalBrl ?? '' }]);
  rb.getCell(4).numFmt = '0.0000'; rb.getCell(5).numFmt = NUM; rb.font = { italic: true };
}

function abaHistorico(wb, dias) {
  const ws = wb.addWorksheet('Histórico', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [12, 16, 16, 12, 16, 16, 14, 12, 12].map((width) => ({ width }));
  cabecalho(ws, ['Dia', 'Total USDT', 'Variação USDT', 'Variação %', 'Bs', 'R$', 'USDT', '1 USDT em Bs', '1 USDT em R$']);
  if (!dias.length) ws.addRow(['Sem histórico ainda: o bot guarda uma foto a cada 10 minutos a partir do deploy.']);
  dias.forEach((d, i) => {
    const r = i + 2;
    const row = ws.addRow([
      d.dia.split('-').reverse().join('/'), d.total,
      i ? { formula: `B${r}-B${r - 1}`, result: d.variacao } : '',
      i ? { formula: `IF(B${r - 1}=0,"",C${r}/B${r - 1})`, result: d.pct } : '',
      d.bob, d.brl, d.usdt, d.precoBob, d.precoBrl,
    ]);
    [2, 3, 5, 6, 7].forEach((k) => { row.getCell(k).numFmt = NUM; });
    row.getCell(4).numFmt = PCT; row.getCell(8).numFmt = '0.0000'; row.getCell(9).numFmt = '0.0000';
    if (d.variacao < 0) row.getCell(3).font = { color: { argb: 'FFC0392B' } };
    else if (d.variacao > 0) row.getCell(3).font = { color: { argb: 'FF00A389' } };
    zebra(row, i);
  });
}

async function gerarExcel(c, dias) {
  const wb = new ExcelJS.Workbook();
  wb.calcProperties.fullCalcOnLoad = true;
  abaCustodia(wb, c);
  abaHistorico(wb, dias);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

module.exports = { gerarExcel };
