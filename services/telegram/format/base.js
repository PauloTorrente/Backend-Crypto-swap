// coisas basicas das mensagens: texto seguro, dinheiro, data e bloco recolhido

const escapeHtml = (t) =>
  String(t ?? '-').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function fmtMoney(value, currency = 'BRL') {
  const v = Number(value);
  if (!Number.isFinite(v)) return `${value} ${currency}`;
  const s = Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (v < 0 ? '-' : '') + ({ BRL: 'R$ ', BOB: 'Bs ' }[currency] || `${currency} `) + s;
}

function fmtDate(iso) {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return String(iso);
  return d
    .toLocaleString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit', month: '2-digit', year: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    })
    .replace(',', '');
}

// nome do cliente do pix, igual em todos os avisos
const clientOf = (o) => {
  if (o.client_kind === 'DIRETO') return 'Transferência direta';
  if (!o.client_name) return null;
  return o.client_kind === 'KYC' ? `${String(o.client_code).replace(/\.0+$/, '')} · ${o.client_name}` : o.client_name;
};

const docOf = (p) => {
  const d = (p && p.document) || {};
  return `${d.type || ''} ${d.number || ''}`.trim() || '-';
};

const bankOf = (p) => {
  const b = (p && p.bank) || {};
  return b.name || b.ispb || '-';
};

// detalhe que fica fechado no telegram, abre com um toque (linhas ja com escapeHtml)
const recolhido = (titulo, linhas) => `<blockquote expandable><b>${titulo}</b>\n${linhas.join('\n')}</blockquote>`;

module.exports = { recolhido, escapeHtml, fmtMoney, fmtDate, clientOf, docOf, bankOf };
