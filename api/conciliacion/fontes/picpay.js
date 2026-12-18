const ExcelJS = require('exceljs');
const { cellValue } = require('../conciliacion.util');

function readPicpay(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
  const header = lines[0].toLowerCase().split(';').map(h => h.trim());
  const idx = name => header.indexOf(name);
  const rows = lines.slice(1).map(line => {
    const c = line.split(';');
    const [y, m, d] = c[idx('data')].split('-').map(Number);
    return {
      date: new Date(Date.UTC(y, m - 1, d)),
      hasTime: false,
      amount: parseFloat(c[idx('valor')]),
      type: c[idx('movimento')].trim(),
      counterparty: c[idx('descrição')].trim()
    };
  });
  return { sheet: 'PICPAY', rows: rows.filter(r => r.amount) };
}

async function isPicpayXlsx(buffer) {
  try {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const ws = wb.worksheets[0];
    const h1 = String(cellValue(ws.getRow(1).getCell(1)) ?? '').trim().toLowerCase();
    const h2 = String(cellValue(ws.getRow(1).getCell(2)) ?? '').trim().toLowerCase();
    return h1 === 'data' && h2 === 'movimento';
  } catch {
    return false;
  }
}

// mesmo extrato exportado em .xlsx, valor ja vem com sinal
async function readPicpayXlsx(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  const header = {};
  ws.getRow(1).eachCell((cell, col) => {
    const t = String(cellValue(cell) ?? '').trim().toLowerCase();
    if (t) header[t] = col;
  });
  const col = name => header[name];
  if (!col('data') || !col('valor')) {
    throw new Error('Extrato do PicPay (.xlsx) sem as colunas esperadas (Data, Movimento, Descrição, Valor)');
  }

  const rows = [];
  ws.eachRow((row, r) => {
    if (r === 1) return;
    const get = name => cellValue(row.getCell(col(name)));
    const raw = get('data');
    const date = raw instanceof Date ? raw : (() => {
      const m = String(raw ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
      return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
    })();
    const amount = parseFloat(String(get('valor') ?? '').replace(',', '.'));
    if (!date || !Number.isFinite(amount) || !amount) return;
    rows.push({
      date,
      hasTime: false,
      amount,
      type: String(get('movimento') ?? '').trim(),
      counterparty: String(get('descrição') ?? '').trim()
    });
  });
  return { sheet: 'PICPAY', rows };
}

module.exports = { readPicpay, isPicpayXlsx, readPicpayXlsx };
