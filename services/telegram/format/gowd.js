// mensagens dos avisos da gowd e do /saldo
const { escapeHtml, str, fmtMoney, fmtDate, linhaLucro, docOf, bankOf, card, wrapPre } = require('./base');

const STATUS_LABEL = {
  PAID: '[ OK ] CONCLUIDO',
  SCHEDULED: '[ .. ] AGENDADO',
  EXPIRED: '[ -- ] EXPIRADO',
  CANCELED: '[ XX ] CANCELADO',
  ERROR: '[ !! ] ERRO',
  ANALYSIS: '[ ?? ] EM ANALISE',
  PENDING: '[ .. ] PROCESSANDO',
  INITIAL: '[ .. ] PROCESSANDO',
};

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

const pixKeyOf = (person) => {
  const pix = (person && person.bank && person.bank.pix) || {};
  return pix.key ? `${pix.type ? pix.type + ' ' : ''}${pix.key}` : null;
};

// Postbacks da GOWD (ORDER-PAYIN.* / ORDER-PAYOUT.* / LOAD / TRANSFER)
function gowdEvent(p, lucro) {
  const event = p.event || '';
  const status = p.status || '';
  const amount = p.amount || {};
  const valor = fmtMoney(amount.value, amount.currency || 'BRL');
  const method = str(p.paymentMethod);
  const saida = gowdDirection(p) === 'out';
  const who = (saida ? p.receiver : p.payer) || {};

  const header = saida
    ? ['>>>  $ TRANSFERENCIA $  >>>', 'E N V I A D A']
    : ['<<<  $ TRANSFERENCIA $  <<<', 'R E C E B I D A'];
  const title = `${saida ? '💸' : '💰'} <b>${escapeHtml(method)} ${saida ? 'ENVIADO' : 'RECEBIDO'}</b> ${STATUS_EMOJI[status] || ''}`;

  const list = [
    [saida ? 'Para' : 'De', who.name],
    ['Doc', docOf(who)],
    ['Banco', bankOf(who)],
  ];
  if (pixKeyOf(who)) list.push(['Chave', pixKeyOf(who)]);
  list.push(['Metodo', method], ['Data', fmtDate(p.paidAt || p.updatedAt)]);
  if (saida && status === 'SCHEDULED' && p.scheduledAt) list.push(['Agenda', fmtDate(p.scheduledAt)]);
  if (p.description) list.push(['Descr.', p.description]);
  if (status === 'ERROR' && p.message) list.push(['Erro', p.message]);

  const art = card(
    header,
    [`${saida ? '-' : '+'} ${valor}`, STATUS_LABEL[status] || status, ...linhaLucro(lucro)],
    list,
    [event || p.type].filter(Boolean)
  );
  const extras = [];
  if (p.endToEndId) extras.push(`🔑 E2E: <code>${escapeHtml(p.endToEndId)}</code>`);
  if (status === 'ANALYSIS') {
    extras.push('⚠️ <b>Pix retido pela GOWD para análise.</b> Aprove no Internet Banking da GOWD com o código enviado por e-mail (prazo: 24h).');
  }
  return wrapPre(title, art, extras.join('\n'));
}

// Outros eventos (KYC, ACCOUNT, ...): cartão genérico em vez de JSON cru
function gowdOther(p) {
  const name = String(p.event || p.type || 'EVENTO');
  const list = [
    ['Status', p.status],
    ['Data', fmtDate(p.updatedAt || p.createdAt)],
  ];
  if (p.message) list.push(['Msg', p.message]);
  if (p.id) list.push(['ID', p.id]);
  return wrapPre(
    `ℹ️ <b>Evento GOWD: ${escapeHtml(name)}</b>`,
    card(['[i]  AVISO DA GOWD  [i]'], [name], list)
  );
}

// /saldo: { PAYMENT: {balance, provisioned} | {error}, ADMINISTRATIVE: ... }
function balance(b) {
  const money = (x) => (x && x.value !== undefined ? fmtMoney(x.value, x.currency || 'BRL') : 'indisponivel');
  const pay = b.PAYMENT || {};
  const adm = b.ADMINISTRATIVE || {};
  const list = [];
  if (adm.error) list.push(['Admin.', 'erro ao consultar']);
  else {
    list.push(['Admin.', money(adm.balance)]);
    if (adm.provisioned && Number(adm.provisioned.value)) list.push(['A comp.', money(adm.provisioned)]);
  }
  list.push(['Data', fmtDate()]);
  const art = card(
    ['$$$   SALDO  DA  CONTA   $$$', 'G O W D'],
    pay.error ? ['erro ao consultar'] : [money(pay.balance), 'CONTA PAGAMENTO'],
    list
  );
  return wrapPre('🏦 <b>Saldo GOWD</b>', art);
}

module.exports = { STATUS_LABEL, gowdDirection, gowdEvent, gowdOther, balance };
