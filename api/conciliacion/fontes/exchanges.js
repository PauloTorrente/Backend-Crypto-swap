const XLSX = require('xlsx');
const { readFirstSheet } = require('./xml');

// "AAAA-MM-DD HH:MM:SS" no fuso do arquivo -> hora da Bolivia guardada como UTC
const BOLIVIA_OFFSET = -4;
function exchangeDate(text, offset = BOLIVIA_OFFSET) {
  const m = String(text ?? '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return null;
  return new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4] - offset + BOLIVIA_OFFSET, +m[5], +m[6]));
}

// "(UTC-04:00)", "(UTC--4)", "UTC+8" → −4, −4, 8
function utcOffset(text) {
  const m = String(text ?? '').match(/UTC\s*([+-]{0,2})\s*(\d{1,2})/i);
  return m ? (m[1].includes('-') ? -1 : 1) * +m[2] : null;
}

const plainNumber = v => (typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/,/g, '')));
const SIDES = { BUY: 'Compra', COMPRA: 'Compra', SELL: 'Venta', VENDA: 'Venta', VENTA: 'Venta' };
const STATUSES = { COMPLETED: 'Completado', CONCLUIDO: 'Completado', COMPLETADO: 'Completado', CANCELED: 'Cancelado', CANCELLED: 'Cancelado', CANCELADO: 'Cancelado', 'TRANSACTION FAILED': 'Fallido' };
const normalized = (map, v) => {
  const key = String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase();
  return map[key] || String(v ?? '').trim();
};

// Primeira aba como linhas de texto: .xls (Bybit) pelo SheetJS, .xlsx pelo leitor de XML acima
async function sheetRows(buffer) {
  if (buffer[0] === 0xd0 && buffer[1] === 0xcf) {
    const wb = XLSX.read(buffer, { type: 'buffer', dense: true });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' });
    return rows.map(r => r.map(c => String(c ?? '').trim()));
  }
  return (await readFirstSheet(buffer)).map((r = []) => [...r].map(c => String(c ?? '').trim()));
}

// Colunas de cada exportação, com os títulos em inglês, português e espanhol
const EXCHANGES = {
  BYBIT: {
    name: 'Bybit',
    columns: {
      order: ['Order No.', 'Nº de orden'],
      side: ['Direction', 'Dirección'],
      currency: ['Fiat Currency', 'Moneda fiat'],
      amount: ['Fiat Amount', 'Monto fiat'],
      price: ['Unit Price', 'Precio unitario'],
      usdt: ['Coin Amount', 'Cantidad de cripto'],
      fee: ['Transaction Fees', 'Comisiones'],
      counterparty: ['Counterparty', 'Contraparte'],
      status: ['Status', 'Estado'],
      date: [/^Time\b/, /^Hora\b/]
    }
  },
  BNB: {
    name: 'Binance',
    // Titular ("Nome") no cabeçalho da exportação → aba; a da empresa fica em BNB
    accounts: [{ match: /MORENO TORRENTE/i, sheet: 'BNBPF', name: 'Binance PF' }],
    columns: {
      order: ['Número do Pedido', 'Order Number', 'Número de orden'],
      side: ['Tipo de Ordem', 'Order Type', 'Tipo de orden'],
      currency: ['Tipo de Fiat', 'Fiat Type', 'Tipo de fiat'],
      amount: ['Preço Total', 'Total Price', 'Precio total'],
      price: ['Preço', 'Price', 'Precio'],
      usdt: ['Quantidade', 'Quantity', 'Cantidad'],
      makerFee: ['Taxa do Maker', 'Maker Fee', 'Comisión del creador'],
      takerFee: ['Taxa do Taker', 'Taker Fee', 'Comisión del tomador'],
      counterparty: ['Contraparte', 'Counterparty', 'Couterparty'],
      status: ['Status', 'Estado'],
      date: ['Hora de Criação', 'Created Time', 'Hora de creación']
    }
  }
};

// → { sheet, headerRow, cols } da exportação que tiver todas as colunas, ou null
function findExchangeHeader(rows) {
  for (const [sheet, cfg] of Object.entries(EXCHANGES)) {
    for (let r = 0; r < Math.min(rows.length, 30); r++) {
      const cells = rows[r] || [];
      const cols = {};
      for (const [key, titles] of Object.entries(cfg.columns)) {
        // Na Bybit "Fiat Currency" aparece duas vezes (moeda do valor e do preço): vale a primeira
        const i = cells.findIndex(c => titles.some(t => (t instanceof RegExp ? t.test(c) : c === t)));
        if (i >= 0) cols[key] = i;
      }
      if (Object.keys(cols).length === Object.keys(cfg.columns).length) return { sheet, headerRow: r, cols };
    }
  }
  return null;
}

// Histórico P2P da Bybit (.xls) ou C2C da Binance (.xlsx) → ordens no formato do parser
function readExchange(rows, found) {
  const { headerRow, cols } = found;
  // Titular: célula depois de "Nome" (Binance); com outra conta da mesma exchange vai para outra aba
  let holder = '';
  for (const cells of rows.slice(0, headerRow)) {
    const i = (cells || []).findIndex(c => c === 'Nome' || c === 'Name' || c === 'Nombre');
    if (i >= 0) holder = cells.slice(i + 1).find(Boolean) || '';
  }
  const account = (EXCHANGES[found.sheet].accounts || []).find(a => a.match.test(holder));
  const sheet = account?.sheet || found.sheet;
  const exchangeName = account?.name || EXCHANGES[found.sheet].name;
  // Fuso: no título da coluna (Bybit "Time (UTC-04:00)") ou no cabeçalho (Binance "Período(UTC--4)")
  const offset =
    utcOffset(rows[headerRow][cols.date]) ??
    rows.slice(0, headerRow).flat().map(utcOffset).find(o => o !== null) ??
    BOLIVIA_OFFSET;

  const orders = [];
  for (const cells of rows.slice(headerRow + 1)) {
    const get = key => cells?.[cols[key]] ?? '';
    const date = exchangeDate(get('date'), offset);
    const amount = plainNumber(get('amount'));
    if (!get('order') || !date || !Number.isFinite(amount) || !amount) continue;
    const fee = ['fee', 'makerFee', 'takerFee'].reduce((s, k) => s + (cols[k] !== undefined ? plainNumber(get(k)) || 0 : 0), 0);
    orders.push({
      order: get('order'),
      date,
      side: normalized(SIDES, get('side')),
      currency: get('currency').toUpperCase(),
      amount,
      price: plainNumber(get('price')),
      usdt: plainNumber(get('usdt')),
      fee,
      counterparty: get('counterparty'),
      status: normalized(STATUSES, get('status'))
    });
  }
  return { sheet, name: holder ? `${exchangeName} – ${holder}` : exchangeName, orders };
}

async function isExchange(buffer) {
  return Boolean(findExchangeHeader(await sheetRows(buffer)));
}

module.exports = { sheetRows, findExchangeHeader, readExchange, isExchange };
