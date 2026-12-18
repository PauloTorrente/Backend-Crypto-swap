const { readFirstSheet } = require('./xml');

// Titular do extrato do Banco Económico → aba da planilha
const ECO_ACCOUNTS = [
  { match: /DON JUAN/i, sheet: 'ECOPJ' },
  { match: /MORENO TORRENTE/i, sheet: 'ECOPF' }
];

const MONTHS = { ENE: 0, FEB: 1, MAR: 2, ABR: 3, MAY: 4, JUN: 5, JUL: 6, AGO: 7, SEP: 8, SEPT: 8, OCT: 9, NOV: 10, DIC: 11 };

// Datas sem fuso, guardadas como UTC (igual ao Excel): "01/Oct/2026" + "08:34:45"
function ecoDate(day, time) {
  const m = String(day).match(/^(\d{1,2})\/([A-Za-z]+)\/(\d{4})$/);
  if (!m || MONTHS[m[2].toUpperCase()] === undefined) return null;
  const [h = 0, min = 0, s = 0] = String(time || '').split(':').map(Number);
  return new Date(Date.UTC(+m[3], MONTHS[m[2].toUpperCase()], +m[1], h, min, s));
}

// "3,626.96" → 3626.96
const ecoNumber = v => (typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/,/g, '')));

async function readEconomico(buffer) {
  const sheet = await readFirstSheet(buffer);

  let holder = '';
  let headerRow = null;
  const cols = {};
  sheet.forEach((cells = [], n) => {
    const text = cells.map(c => String(c ?? '').trim());
    const i = text.indexOf('Titular:');
    if (i >= 0) holder = text.slice(i + 1).find(Boolean) || '';
    if (!headerRow && text[1] === 'Fecha' && text.includes('Monto')) {
      headerRow = n;
      text.forEach((c, col) => c && (cols[c] = col));
    }
  });
  if (!headerRow) throw new Error('Extrato do Banco Económico sem a linha de títulos (Fecha, Hora, ..., Monto)');

  const account = ECO_ACCOUNTS.find(a => a.match.test(holder));
  if (!account) throw new Error(`Extrato do Banco Económico de titular desconhecido: "${holder}"`);

  const rows = [];
  sheet.forEach((cells = [], n) => {
    if (n <= headerRow) return;
    const get = title => cells[cols[title]] ?? '';
    const date = ecoDate(get('Fecha'), get('Hora'));
    const amount = ecoNumber(get('Monto'));
    if (!date || !Number.isFinite(amount) || !amount) return;
    rows.push({
      date,
      hasTime: true,
      amount,
      type: String(get('Transacción')).trim(),
      counterparty: String(get('Nota')).trim(),
      balance: ecoNumber(get('Saldo'))
    });
  });
  return { sheet: account.sheet, holder, rows };
}

async function isEconomico(buffer) {
  const first = await readFirstSheet(buffer);
  return String(first[1]?.[1] ?? '').startsWith('Extracto de Caja');
}

module.exports = { readEconomico, isEconomico };
