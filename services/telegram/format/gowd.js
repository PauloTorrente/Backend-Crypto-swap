// mensagens dos avisos da gowd e do /saldo
const { escapeHtml, fmtMoney, fmtDate, docOf, bankOf, clientOf } = require('./base');

const LEGENDA = { SCHEDULED: 'agendado', EXPIRED: 'expirado', CANCELED: 'cancelado', ERROR: 'DEU ERRO', ANALYSIS: 'EM ANÁLISE', PENDING: 'processando', INITIAL: 'processando' };

const STATUS_EMOJI = { PAID: '✅', SCHEDULED: '🕒', EXPIRED: '⌛', CANCELED: '🚫', ERROR: '❌', ANALYSIS: '🔎', PENDING: '⏳', INITIAL: '⏳' };

// ve se o aviso e pix enviado (out) ou recebido (in), as vezes vem so type TRANSFER sem event
function gowdDirection(p) {
  const event = String(p.event || '');
  const type = String(p.type || '');
  if (event.includes('PAYOUT') || ['PAY-OUT', 'PAYOUT', 'TRANSFER'].includes(type)) return 'out';
  if (event.includes('PAYIN') || ['PAY-IN', 'PAYIN', 'LOAD'].includes(type)) return 'in';
  if (p.receiver && !p.payer) return 'out';
  if (p.payer) return 'in';
  return null;
}

// aviso da gowd (enviado ou recebido): quem, quanto e o que precisa fazer. r = { order, lucro } quando saiu pelo bot
function gowdEvent(p, { order, lucro } = {}) {
  const e = escapeHtml;
  const { status = '' } = p;
  const saida = gowdDirection(p) === 'out';
  const who = (saida ? p.receiver : p.payer) || {};
  const valor = fmtMoney((p.amount || {}).value, (p.amount || {}).currency || 'BRL');
  const banco = bankOf(who) === '-' ? '' : ` (${e(bankOf(who))})`;
  const cliente = order && clientOf(order);
  const feito = { PAID: saida ? 'Pix enviado' : 'Pix recebido' }[status] || `Pix ${saida ? 'enviado' : 'recebido'}: ${e(LEGENDA[status] || status)}`;

  const x = [`${status === 'PAID' ? (saida ? '✅' : '💰') : STATUS_EMOJI[status] || '•'} <b>${e(cliente || who.name || 'Sem nome')}</b> · ${feito}`];
  x.push(order && order.bob_amount ? `<b>${fmtMoney(order.bob_amount, 'BOB')}</b> ➜ <b>${valor}</b>` : `<b>${saida ? '-' : '+'} ${valor}</b>`);
  if (Number.isFinite(lucro)) x.push(`${lucro < 0 ? '📉 Prejuízo' : '📈 Lucro'} <b>${fmtMoney(Math.abs(lucro))}</b>`);
  if (cliente && who.name) x.push(`➡️ Para: ${e(who.name)}${banco}`);
  else if (!cliente) x.push(`🏦 ${[bankOf(who), docOf(who)].filter((v) => v !== '-').map(e).join(' · ') || 'banco não informado'}`);
  if (status === 'ERROR' && p.message) x.push(`⚠️ ${e(p.message)}`);
  if (status === 'SCHEDULED' && p.scheduledAt) x.push(`🕒 Agendado para ${fmtDate(p.scheduledAt)}`);
  if (status === 'ANALYSIS') x.push('⚠️ <b>Pix retido pela GOWD para análise.</b> Aprove no Internet Banking da GOWD com o código enviado por e-mail (prazo: 24h).');
  const fim = [saida && (order ? `por ${e(order.requested_by)}` : 'não saiu pelo bot'), p.description && !order && e(p.description), fmtDate(p.paidAt || p.updatedAt)];
  return [...x, `<i>${fim.filter(Boolean).join(' · ')}</i>`].join('\n');
}

// outros eventos da gowd (KYC, ACCOUNT...)
function gowdOther(p) {
  const e = escapeHtml;
  const x = [`ℹ️ <b>GOWD: ${e(p.event || p.type || 'evento')}</b>${p.status ? ` · ${e(p.status)}` : ''}`];
  if (p.message) x.push(e(p.message));
  x.push(`<i>${fmtDate(p.updatedAt || p.createdAt)}${p.id ? ` · ${e(p.id)}` : ''}</i>`);
  return x.join('\n');
}

// /saldo: { PAYMENT: {balance, provisioned} | {error}, ADMINISTRATIVE: ... }
function balance(b) {
  const money = (x) => (x && x.value !== undefined ? fmtMoney(x.value, x.currency || 'BRL') : 'indisponível');
  const pay = b.PAYMENT || {};
  const adm = b.ADMINISTRATIVE || {};
  const x = [`🏦 <b>GOWD:</b> ${pay.error ? 'erro ao consultar' : `<b>${money(pay.balance)}</b>`}`];
  if (adm.error) x.push('Conta administrativa: erro ao consultar');
  else {
    const comp = adm.provisioned && Number(adm.provisioned.value) ? ` (a compensar ${money(adm.provisioned)})` : '';
    if (!adm.balance || Number(adm.balance.value) || comp) x.push(`Conta administrativa: ${money(adm.balance)}${comp}`);
  }
  return x.join('\n');
}

module.exports = { gowdDirection, gowdEvent, gowdOther, balance };
