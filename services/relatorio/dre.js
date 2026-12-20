// excel no molde do DRE (DRE, Por dia, Operações em BRL): cada cambio convertido pra USDT e valorizado em R$
const ExcelJS = require('exceljs');

const AZUL = 'FF1F4E78';
const R$ = '#,##0.00;[RED]-#,##0.00';
const FONTE = { name: 'Arial', size: 10 };
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const br = (iso) => iso.split('-').reverse().join('/');
const diaUtc = (iso) => new Date(`${iso}T00:00:00Z`);

function titulo(tipo, p) {
  const [a, m] = p.desde.split('-').map(Number);
  if (tipo === 'mes') return `${MESES[m - 1]} de ${a}`;
  if (tipo === 'semana') return `Semana de ${br(p.desde)} a ${br(p.hasta)}`;
  return `Dia ${br(p.desde)}`;
}

// uma linha por cambio: o que entrou e o que saiu viram USDT pelo preco de cada lado
function operacoes(cambios) {
  return cambios.map((c) => {
    const brl = c.recibido.moneda === 'BRL' ? c.precio_usdt_recibida : c.precio_usdt_entregada;
    const bob = (c.recibido.moneda === 'BOB' ? c.recibido : c.entregado).lancamentos[0];
    const hora = bob ? bob.fecha.slice(11, 19) : '';
    return {
      data: c.fecha, hora: hora === '00:00:00' ? '' : hora, cliente: c.cliente, moeda: c.recibido.moneda, valor: c.recibido.monto,
      usdtIn: c.recibido.monto / c.precio_usdt_recibida, usdtOut: -c.entregado.monto / c.precio_usdt_entregada,
      cotacao: brl, base: c.confianza,
    };
  }).sort((x, y) => (x.data + x.hora).localeCompare(y.data + y.hora));
}

function cabecalho(ws, nomes) {
  const r = ws.addRow(nomes);
  r.eachCell((c) => {
    c.font = { ...FONTE, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AZUL } };
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
}

function abaOperacoes(wb, ops) {
  const ws = wb.addWorksheet('Operações em BRL', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [11, 12, 34, 19.75, 30.05, 13, 13, 11, 14, 14, 12, 8, 12].map((width) => ({ width }));
  cabecalho(ws, ['Data', 'Hora (UTC-4)', 'Cliente', 'Moeda recebida', 'Valor recebido (moeda recebida)', 'USDT recebido', 'USDT entregue',
    'Cotação USDT/BRL', 'Receita R$', 'Custo do USDT R$', 'Lucro R$', 'Margem', 'Base']);
  ops.forEach((o, i) => {
    const r = i + 2;
    const row = ws.addRow([diaUtc(o.data), o.hora, o.cliente, o.moeda, o.valor, o.usdtIn, o.usdtOut, o.cotacao,
      { formula: `F${r}*H${r}`, result: o.usdtIn * o.cotacao }, { formula: `-G${r}*H${r}`, result: -o.usdtOut * o.cotacao },
      { formula: `I${r}-J${r}` }, { formula: `IFERROR(K${r}/I${r},0)` }, o.base]);
    row.font = FONTE;
    row.getCell(1).numFmt = 'dd/mm/yyyy';
    [5, 6, 7, 9, 10, 11].forEach((k) => { row.getCell(k).numFmt = R$; });
    row.getCell(8).numFmt = '0.0000'; row.getCell(12).numFmt = '0.00%';
  });
  if (ops.length) ws.autoFilter = `A1:M${ops.length + 1}`;
  return ops.length + 1;
}

const mediana = (v) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };

function abaPorDia(wb, ops, p, fim) {
  const ws = wb.addWorksheet('Por dia', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [12, 11, 14, 16, 16, 14, 10].map((width) => ({ width }));
  cabecalho(ws, ['Data', 'Operações', 'Cotação USDT/BRL (mediana)', 'Receita R$', 'Custo do USDT R$', 'Lucro R$', 'Margem']);
  const O = `'Operações em BRL'!`;
  let r = 1;
  for (let d = diaUtc(p.desde); d <= diaUtc(p.hasta); d = new Date(+d + 86400000)) {
    r += 1;
    const iso = d.toISOString().slice(0, 10);
    const row = ws.addRow([d, { formula: `COUNTIF(${O}$A$2:$A$${fim},A${r})` }, mediana(ops.filter((o) => o.data === iso).map((o) => o.cotacao)),
      { formula: `SUMIF(${O}$A$2:$A$${fim},A${r},${O}$I$2:$I$${fim})` }, { formula: `SUMIF(${O}$A$2:$A$${fim},A${r},${O}$J$2:$J$${fim})` },
      { formula: `D${r}-E${r}` }, { formula: `IFERROR(F${r}/D${r},0)` }]);
    row.font = FONTE;
    row.getCell(1).numFmt = 'dd/mm/yyyy'; row.getCell(3).numFmt = '0.0000'; row.getCell(7).numFmt = '0.00%';
    [4, 5, 6].forEach((k) => { row.getCell(k).numFmt = R$; });
  }
  const tot = ws.addRow(['TOTAL', { formula: `SUM(B2:B${r})` }, '', { formula: `SUM(D2:D${r})` }, { formula: `SUM(E2:E${r})` },
    { formula: `SUM(F2:F${r})` }, { formula: `IFERROR(F${r + 1}/D${r + 1},0)` }]);
  tot.font = { ...FONTE, bold: true };
  [4, 5, 6].forEach((k) => { tot.getCell(k).numFmt = R$; });
  tot.getCell(7).numFmt = '0.00%';
}

function abaDre(wb, tipo, p, fim) {
  const ws = wb.addWorksheet('DRE');
  ws.columns = [{ width: 62 }, { width: 18 }];
  ws.addRow([titulo(tipo, p)]).font = { ...FONTE, bold: true, size: 14, color: { argb: AZUL } };
  ws.addRow([`Intermediação de Criptoativos (USDT) · valores em R$ · período ${br(p.desde)} a ${br(p.hasta)}`]).font = FONTE;
  ws.addRow(['Documento gerencial, não auditado. Ler junto com as notas abaixo.']).font = { ...FONTE, italic: true, color: { argb: 'FF595959' } };
  ws.addRow([]);
  cabecalho(ws, ['Conta', 'R$']);
  const O = `'Operações em BRL'!`;
  const linhas = [
    ['Receita Operacional Bruta (Volume total de vendas de USDT)', { formula: `SUM(${O}$I$2:$I$${fim})` }, 'FFD6E4F0'],
    ['(-) Deduções (Impostos incidentes, PIS/COFINS, ISS se aplicável)', 0],
    ['(=) Receita Operacional Líquida', { formula: 'B6+B7' }, 'FFF2F6FB'],
    ['(-) Custo dos Serviços Prestados / Custo do USDT vendido', { formula: `-SUM(${O}$J$2:$J$${fim})` }],
    ['(=) Lucro Bruto', { formula: 'B8+B9' }, 'FFF2F6FB'],
    ['(-) Despesas com Vendas', 0],
    ['(-) Despesas Administrativas (Operacionais)', 0],
    ['(=) Resultado Operacional (EBIT)', { formula: 'B10+B11+B12' }, 'FFF2F6FB'],
    ['(-) Despesas Financeiras Líquidas', 0],
    ['(=) Resultado Antes do IRPJ/CSLL', { formula: 'B13+B14' }, 'FFF2F6FB'],
    ['(-) IRPJ e CSLL', 0],
    ['(=) Lucro Líquido do Exercício', { formula: 'B15+B16' }, 'FFD6E4F0'],
  ];
  for (const [conta, valor, cor] of linhas) {
    const row = ws.addRow([conta, valor]);
    row.font = { ...FONTE, bold: Boolean(cor) };
    row.getCell(2).numFmt = R$;
    if (cor) row.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: cor } }; });
  }
}

async function gerarDre(tipo, p, cambios) {
  const wb = new ExcelJS.Workbook();
  wb.calcProperties.fullCalcOnLoad = true;
  const ops = operacoes(cambios);
  const fim = Math.max(2, ops.length + 1);
  abaDre(wb, tipo, p, fim);
  abaPorDia(wb, ops, p, fim);
  abaOperacoes(wb, ops);
  return { arquivo: Buffer.from(await wb.xlsx.writeBuffer()), ops };
}

module.exports = { gerarDre, operacoes, titulo };
