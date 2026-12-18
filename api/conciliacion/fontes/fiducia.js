const ExcelJS = require('exceljs');
const { cellValue } = require('../conciliacion.util');

async function isFiducia(buffer) {
  try {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const ws = wb.getWorksheet('Movimientos');
    if (!ws) return false;
    return /Extracto Fid[uú]cia/i.test(String(ws.getRow(1).getCell(1).value ?? ''));
  } catch {
    return false;
  }
}

// aba "Movimientos": titulos na linha 4, entrada e saida em colunas separadas
async function readFiducia(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.getWorksheet('Movimientos');
  if (!ws) throw new Error('Extrato da Fiducia sem a aba "Movimientos"');

  const HEADER_ROW = 4;
  const header = {};
  ws.getRow(HEADER_ROW).eachCell((cell, col) => {
    const t = String(cellValue(cell) ?? '').trim();
    if (t) header[t] = col;
  });
  const col = title => header[title];
  const obrigatorias = ['Fecha', 'Tipo', 'Contraparte', 'Entrada (R$)', 'Salida (R$)', 'Saldo extracto (R$)'];
  if (obrigatorias.some(t => !col(t))) {
    throw new Error('Extrato da Fiducia sem as colunas esperadas (Fecha, Tipo, Contraparte, Entrada/Salida, Saldo)');
  }

  const num = v => (typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.')));
  const rows = [];
  ws.eachRow((row, r) => {
    if (r <= HEADER_ROW) return; // pula titulo/periodo/linha em branco/cabecalho
    const get = title => cellValue(row.getCell(col(title)));
    const date = get('Fecha');
    if (!(date instanceof Date) || isNaN(date)) return; // pula "Saldo anterior" e linhas sem data

    const entrada = num(get('Entrada (R$)'));
    const salida = num(get('Salida (R$)'));
    const amount = entrada ? entrada : salida ? -salida : null;
    if (!amount) return;

    rows.push({
      date,
      hasTime: false,
      amount,
      type: String(get('Tipo') ?? '').trim(),
      counterparty: String(get('Contraparte') ?? '').trim(),
      balance: num(get('Saldo extracto (R$)'))
    });
  });
  return { sheet: 'FIDU', rows };
}

// outra exportacao: valor com sinal e tipo + contraparte juntos na descricao
const FIDUCIA_RAW_COLUMNS = ['fecha', 'descripcion', 'valor', 'saldo'];

async function fiduciaRawSheet(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets.find(w => w.name.trim().toLowerCase() === 'movimientos');
  if (!ws) return null;
  const header = {};
  ws.getRow(1).eachCell((cell, col) => {
    const t = String(cellValue(cell) ?? '').trim().toLowerCase();
    if (t) header[t] = col;
  });
  return FIDUCIA_RAW_COLUMNS.every(c => header[c]) ? { ws, header } : null;
}

async function isFiduciaRaw(buffer) {
  try {
    return Boolean(await fiduciaRawSheet(buffer));
  } catch {
    return false;
  }
}

// "Pix recebido de X" → ['Pix recebido', 'X']; "Tarifa Pix" → ['Tarifa Pix', '']
function splitDescription(text) {
  const m = text.match(/^(.*?)\s+(?:de|para)\s+(.+)$/i);
  if (!m || /^tarifa/i.test(text)) return [text, ''];
  return [m[1].trim(), m[2].replace(/\s+-\s*$/, '').trim()];
}

async function readFiduciaRaw(buffer) {
  const { ws, header } = await fiduciaRawSheet(buffer);
  const num = v => (typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.')));
  const rows = [];
  ws.eachRow((row, r) => {
    if (r === 1) return;
    const get = name => cellValue(row.getCell(header[name]));
    const date = get('fecha');
    const amount = num(get('valor'));
    if (!(date instanceof Date) || isNaN(date) || !Number.isFinite(amount) || !amount) return;
    const [type, counterparty] = splitDescription(String(get('descripcion') ?? '').trim());
    rows.push({ date, hasTime: false, amount, type, counterparty, balance: num(get('saldo')) });
  });
  return { sheet: 'FIDU', rows };
}

const lerFiducia = async buffer => ((await isFiducia(buffer)) ? readFiducia(buffer) : readFiduciaRaw(buffer));
const ehFiducia = async buffer => (await isFiducia(buffer)) || (await isFiduciaRaw(buffer));

module.exports = { lerFiducia, ehFiducia };
