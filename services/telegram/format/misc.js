// login, startup, /cambio e /lucro
const { escapeHtml, fmtDate, line, top, mid, bottom, card, wrapPre } = require('./base');

function loginAttempt(d) {
  const ok = Boolean(d.success);
  const title = ok ? '🔓 <b>Login realizado</b>' : '🚨 <b>ALERTA: tentativa de login falhou</b> 🚨';
  const header = ok ? ['[*]  ACESSO AO SISTEMA  [*]'] : ['/!\\  ALERTA DE SEGURANCA  /!\\'];
  const highlight = ok ? ['LOGIN AUTORIZADO', '[ OK ]'] : ['!!! LOGIN NEGADO !!!', '[ XX ]'];
  const list = [
    ['Usuario', d.email],
    ['IP', d.ip],
    ['Browser', d.user_agent],
    ['Data', fmtDate(d.timestamp)],
  ];
  if (d.reason) list.push(['Motivo', d.reason]);
  return wrapPre(title, card(header, highlight, list));
}

function accessGranted() {
  return (
    wrapPre('🔐 <b>Bot liberado</b>', [top(), line('ACESSO  AUTORIZADO'), line('[ OK ]'), bottom()].join('\n')) +
    '\n🔔 Você vai receber os avisos de <b>login</b> e <b>transferências</b>.\nUse /stop para parar.'
  );
}

function startup() {
  const art = [
    top(),
    line(),
    line('____   ___  _   _'),
    line('|  _ \\ / _ \\| \\ | |'),
    line('| | | | | | |  \\| |'),
    line('| |_| | |_| | |\\  |'),
    line('|____/ \\___/|_| \\_|'),
    line(),
    line('J U A N   F I N A N C E'),
    mid(),
    line('bot de notificacoes ONLINE'),
    line(fmtDate()),
    bottom(),
  ].join('\n');
  return wrapPre('🤖 <b>Bot iniciado</b>', art);
}

// pairs: { bob_per_brl, margin, BOB_BRL, BRL_BOB } | usdt: { BRL: {mid, sources}, BOB: {...} }
function cambio(pairs, usdt, amount, defaultMargin) {
  const n = (v, d = 4) => Number(v).toFixed(d);
  const custom = defaultMargin !== undefined && Math.abs(pairs.margin - defaultMargin) > 1e-9;
  const list = [
    ['BOB->BRL', n(pairs.BOB_BRL)],
    ['BRL->BOB', n(pairs.BRL_BOB)],
  ];
  if (amount > 0) {
    const br = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    list.push(['Simul.', `${br(amount)} BRL = ${br(amount * pairs.BRL_BOB)} BOB`]);
    list.push(['Simul.', `${br(amount)} BOB = ${br(amount / pairs.BOB_BRL)} BRL`]);
  }
  const footer = [];
  for (const [cur, label] of [['BRL', 'USDT/BRL spot'], ['BOB', 'USDT/BOB p2p']]) {
    const u = usdt[cur];
    if (!u) continue;
    footer.push(`${label}: ${n(u.mid)}`);
    for (const s of u.sources || []) footer.push(`${s.exchange} ${n(s.buy)}/${n(s.sell)}`);
  }
  const art = card(
    ['$$$   CAMBIO  BOB/BRL   $$$'],
    [
      `BOB/BRL ${n(pairs.bob_per_brl)}`,
      pairs.manual ? 'cambio definido no /taxa' : `margem ${n(pairs.margin, 3)}` + (custom ? ` (padrao ${n(defaultMargin, 3)})` : ''),
    ],
    [...list, ['Data', fmtDate()]],
    footer
  );
  const line =
    `BOB/BRL ${n(pairs.bob_per_brl)} | BOB→BRL ${n(pairs.BOB_BRL)} | ` +
    `BRL→BOB ${n(pairs.BRL_BOB)} (${pairs.manual ? 'definido no /taxa' : `margem ${n(pairs.margin, 3)}`})`;
  const title = custom ? `💱 <b>Câmbio BOB/BRL</b> — margem ${n(pairs.margin, 3)}` : '💱 <b>Câmbio BOB/BRL</b>';
  const note = custom ? '\n<i>Simulação com margem personalizada. A cotação do sistema continua com a margem padrão.</i>' : '';
  return wrapPre(title, art, `<code>${escapeHtml(line)}</code>${note}`);
}

// r = resultado do withProfit (cambios.service), com os preços USDT de agora
function lucro(r) {
  const br = (v, d = 2) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const cur = (v, c) => (c === 'BRL' ? `R$ ${br(v)}` : `Bs ${br(v)}`);
  const ganho = r.profit_usdt >= 0;
  const art = card(
    ['$$$  SIMULACAO DE LUCRO  $$$'],
    [`${ganho ? '+' : '-'} R$ ${br(Math.abs(r.profit_brl))}`, `${br(r.profit_usdt, 2)} USDT | ${br(r.margin * 100, 2)}%`],
    [
      ['Recebe', cur(r.amount_received, r.currency_received)],
      ['  =USDT', br(r.received_usdt, 2)],
      ['Entrega', cur(r.amount_delivered, r.currency_delivered)],
      ['  =USDT', br(r.delivered_usdt, 2)],
      ['Mercado', cur(r.market_delivery, r.currency_delivered)],
      ['Data', fmtDate()],
    ],
    [
      `USDT/BRL ${Number(r.currency_received === 'BRL' ? r.usdt_price_received : r.usdt_price_delivered).toFixed(4)}`,
      `USDT/BOB ${Number(r.currency_received === 'BOB' ? r.usdt_price_received : r.usdt_price_delivered).toFixed(4)}`,
    ]
  );
  const title = ganho ? '📈 <b>Lucro do câmbio</b>' : '📉 <b>PREJUÍZO no câmbio</b>';
  return wrapPre(title, art, '<i>Simulação com o preço do USDT de agora. Nada foi registrado.</i>');
}

module.exports = { loginAttempt, accessGranted, startup, cambio, lucro };
