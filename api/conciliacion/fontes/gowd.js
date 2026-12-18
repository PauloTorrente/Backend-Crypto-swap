const XLSX = require('xlsx');

// exportacao Payins/Payouts da GOWD: um Pix por linha com Id unico, hora ja em UTC-4
const GOWD_SHEETS = { payins: 1, payouts: -1 };
const GOWD_REQUIRED = ['Id', 'Status', 'Amount Value', 'Created At'];
const gowdNum = v => (typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')));

// Lido pelo SheetJS: o .xlsx da GOWD tem abas com nome de UUID que o exceljs não abre
function gowdSheets(buffer) {
  const wb = XLSX.read(buffer, { type: 'buffer', dense: true });
  const found = [];
  for (const name of wb.SheetNames) {
    const sign = GOWD_SHEETS[name.trim().toLowerCase()];
    if (!sign) continue;
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '' });
    const header = {};
    (rows[0] || []).forEach((t, col) => {
      const title = String(t ?? '').trim();
      if (title) header[title] = col;
    });
    if (GOWD_REQUIRED.every(c => header[c] !== undefined)) found.push({ rows, header, sign });
  }
  return found;
}

function isGowd(buffer) {
  try {
    return gowdSheets(buffer).length > 0;
  } catch {
    return false;
  }
}

// "24/11/2026 16:24:18" → Date (hora local guardada como UTC, igual aos outros extratos)
function gowdDate(v) {
  if (v instanceof Date && !isNaN(v)) return v;
  const m = String(v ?? '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  return m ? new Date(Date.UTC(+m[3], m[2] - 1, +m[1], +m[4], +m[5], +(m[6] || 0))) : null;
}

// → { sheet: 'GOWD', transfers: [{ id, kind, status, date, amount, fee, counterparty, ... }] }
function readGowd(buffer) {
  const transfers = [];
  for (const { rows, header, sign } of gowdSheets(buffer)) {
    const kind = sign > 0 ? 'payin' : 'payout';
    for (const cells of rows.slice(1)) {
      const get = name => (header[name] !== undefined ? cells[header[name]] : '');
      const id = String(get('Id') ?? '').trim();
      const value = gowdNum(get('Amount Value'));
      if (!id || !Number.isFinite(value) || !value) continue;
      const fee = ['Fee Add', 'Fee Fix', 'Fee Var'].reduce((s, k) => s + (gowdNum(get(k)) || 0), 0);
      const counterparty = kind === 'payin' ? get('Customer Full Name') : get('Receiver Name');
      transfers.push({
        id,
        kind,
        status: String(get('Status') ?? '').trim().toUpperCase(),
        date: gowdDate(get('Paid At')) || gowdDate(get('Created At')),
        refundedAt: gowdDate(get('Refunded At')),
        amount: sign * Math.abs(value),
        fee: Math.round(fee * 100) / 100,
        counterparty: String(counterparty ?? '').trim(),
        bank: String(get('Bank Name') ?? '').trim(),
        description: String(get('Description') ?? '').trim(),
        e2e: String(get('End To End Id') ?? '').trim()
      });
    }
  }
  return { sheet: 'GOWD', transfers };
}

// Banco do pagador pelo ISPB que abre o End To End Id (E + 8 dígitos)
const ISPB_BANKS = {
  '00000000': 'Banco do Brasil', '00360305': 'Caixa', '60746948': 'Bradesco', '60701190': 'Itaú',
  '90400888': 'Santander', '18236120': 'Nubank', '00416968': 'Inter', '22896431': 'PicPay',
  '10573521': 'Mercado Pago', '31872495': 'C6 Bank', '16501555': 'Stone', '13140088': 'Cloudwalk/InfinitePay',
  '08561701': 'PagBank', '20855875': 'Neon', '09554480': 'Efí', '01181521': 'Sicredi'
};
const payerBank = e2e => {
  const ispb = String(e2e || '').match(/^E(\d{8})/)?.[1];
  return ispb ? ISPB_BANKS[ispb] || `ISPB ${ispb}` : 'banco desconhecido';
};

// transferencias -> lancamentos (Pix + tarifa + devolucao); so PAID move dinheiro
function gowdRows(transfers) {
  const rows = [];
  for (const t of transfers) {
    if (t.status !== 'PAID' || !t.date) continue;
    const what = t.kind === 'payin' ? 'Pix recebido' : 'Pix enviado';
    let counterparty = t.counterparty;
    let type = `${what} (GOWD)`;
    if (t.kind === 'payin' && /binance|P2P|pagamento da ordem/i.test(t.description)) {
      // Venda de USDT na Binance paga por Pix na GOWD: não é câmbio de cliente
      type = 'Pix recebido P2P (GOWD)';
      counterparty = `Binance P2P ${t.description.match(/\d{15,}/)?.[0] || ''}`.trim();
    } else if (t.kind === 'payin' && (!counterparty || /JOAO SOLUCOES/i.test(counterparty))) {
      // A GOWD preenche o "cliente" com a própria empresa: o pagador real não vem na exportação
      counterparty = `Pagador não identificado (${payerBank(t.e2e)})`;
    } else {
      const extra = [t.bank, t.description && t.description !== 'PIX' ? t.description : ''].filter(Boolean).join(' · ');
      if (extra) counterparty += ` (${extra})`;
    }
    rows.push({ date: t.date, hasTime: true, amount: t.amount, type, counterparty, ref: t.id });
    if (t.fee) rows.push({ date: t.date, hasTime: true, amount: -t.fee, type: 'Tarifa Pix (GOWD)', counterparty: t.counterparty, ref: `${t.id}:fee` });
    if (t.refundedAt) rows.push({ date: t.refundedAt, hasTime: true, amount: -t.amount, type: `${what} devolvido (GOWD)`, counterparty: t.counterparty, ref: `${t.id}:refund` });
  }
  return rows.sort((a, b) => a.date - b.date || String(a.ref).localeCompare(String(b.ref)));
}

module.exports = { isGowd, readGowd, gowdRows };
