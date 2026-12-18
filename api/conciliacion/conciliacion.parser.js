// le as abas de extrato do "Relatorio de lucro"; colunas achadas pelo titulo da linha 1
const ExcelJS = require('exceljs');
const { BANKS, P2P } = require('./conciliacion.config');
const { linkedRows } = require('./conciliacion.links');
const { cellValue: value } = require('./conciliacion.util');

const num = v => {
  if (typeof v === 'number') return v;
  const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

// O Excel guarda datas sem fuso; o exceljs devolve como UTC, então lemos tudo em UTC
const asDate = v => (v instanceof Date && !isNaN(v) ? v : null);

function readSheet(ws, columns) {
  const header = {};
  ws.getRow(1).eachCell((cell, col) => {
    header[String(value(cell) ?? '').trim()] = col;
  });
  const missing = Object.values(columns).filter(title => !header[title]);
  if (missing.length) throw new Error(`Aba ${ws.name}: faltam as colunas ${missing.join(', ')}`);

  const rows = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const r = { row: n };
    for (const [key, title] of Object.entries(columns)) r[key] = value(row.getCell(header[title]));
    rows.push(r);
  });
  return { header, rows };
}

function parseBank(ws, sheet, cfg) {
  const { currency, ...columns } = cfg;
  const { header, rows } = readSheet(ws, columns);
  const letter = ws.getColumn(header[columns.amount]).letter;

  return rows
    .map(r => {
      const date = asDate(r.date);
      const amount = num(r.amount);
      if (!date || !amount) return null;
      return {
        id: `${sheet}!${letter}${r.row}`, // vira a fórmula na aba Cambios (ex.: =PICPAY!E3)
        sheet,
        row: r.row,
        currency,
        date,
        // FIDU e PICPAY só têm o dia; ECOPF/ECOPJ têm a hora
        hasTime: date.getUTCHours() + date.getUTCMinutes() + date.getUTCSeconds() > 0,
        amount,
        type: String(r.type ?? '').trim(),
        counterparty: String(r.counterparty ?? '').trim()
      };
    })
    .filter(Boolean);
}

function parseP2P(ws, sheet, { name, ...cfg }) {
  return readSheet(ws, cfg)
    .rows.map(r => {
      const date = asDate(r.date);
      const amount = num(r.amount);
      if (!date || !amount || String(r.status).trim() !== 'Completado') return null;
      return {
        id: `${sheet}#${r.order}`,
        sheet,
        row: r.row,
        order: String(r.order),
        date,
        side: String(r.side).trim(), // Compra = pagamos fiat; Venta = recebemos fiat
        currency: String(r.fiat).trim().toUpperCase(),
        amount,
        price: num(r.price),
        usdt: num(r.usdt),
        counterparty: String(r.counterparty ?? '').trim(),
        status: 'Completado'
      };
    })
    .filter(Boolean);
}

// buffer: conteúdo do .xlsx → { bank: [...], p2p: [...], linked: Map, sheets: [nomes lidos] }
async function parseRelatorio(buffer) {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer);
  } catch {
    throw new Error('O arquivo não é um .xlsx válido');
  }

  const bank = [];
  const p2p = [];
  const sheets = [];
  for (const [name, cfg] of Object.entries(BANKS)) {
    const ws = wb.getWorksheet(name);
    if (!ws) continue;
    bank.push(...parseBank(ws, name, cfg));
    sheets.push(name);
  }
  for (const [name, cfg] of Object.entries(P2P)) {
    const ws = wb.getWorksheet(name);
    if (!ws) continue;
    p2p.push(...parseP2P(ws, name, cfg));
    sheets.push(name);
  }
  if (!bank.length) throw new Error(`Nenhum extrato encontrado (abas esperadas: ${Object.keys(BANKS).join(', ')})`);
  return { bank, p2p, linked: linkedRows(wb), sheets };
}

module.exports = { parseRelatorio, BANKS, P2P };
