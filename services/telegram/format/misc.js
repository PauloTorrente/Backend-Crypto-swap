// login, startup, /cambio e /lucro
const { escapeHtml, fmtDate, fmtMoney, recolhido } = require('./base');

const br = (v, d = 2) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });

function loginAttempt(d) {
  const e = escapeHtml;
  const titulo = d.success ? '🔓 Login no sistema' : '🚨 <b>Tentativa de login falhou</b>';
  return `${titulo}: <b>${e(d.email)}</b>${d.reason ? `\n⚠️ ${e(d.reason)}` : ''}\n<i>IP ${e(d.ip)} · ${fmtDate(d.timestamp)}${d.success ? '' : `\n${e(d.user_agent)}`}</i>`;
}

const accessGranted = () => '🔐 <b>Bot liberado</b>\nVocê vai receber os avisos de câmbios, transferências e login. Use /stop para parar.';

const startup = () => `🤖 Bot reiniciado · ${fmtDate()}`;

// pairs: { bob_per_brl, margin, BOB_BRL, BRL_BOB } | usdt: { BRL: {mid, sources}, BOB: {...} }
function cambio(pairs, usdt, amount, defaultMargin) {
  const custom = defaultMargin !== undefined && Math.abs(pairs.margin - defaultMargin) > 1e-9;
  const x = [
    `💱 <b>Câmbio${custom ? ` com margem de ${br(pairs.margin, 3)}` : ''}</b>`,
    `Bs ➜ R$: divide por <b>${br(pairs.BOB_BRL, 4)}</b>`,
    `R$ ➜ Bs: multiplica por <b>${br(pairs.BRL_BOB, 4)}</b>`,
  ];
  if (amount > 0) {
    x.push('', `Bs ${br(amount)} ➜ <b>R$ ${br(amount / pairs.BOB_BRL)}</b>`, `R$ ${br(amount)} ➜ <b>Bs ${br(amount * pairs.BRL_BOB)}</b>`);
  }
  if (custom) x.push('<i>Simulação: o câmbio em uso não mudou.</i>');
  const linhas = [`Mercado: ${br(pairs.bob_per_brl, 4)} · ${pairs.manual ? 'câmbio definido no /taxa' : `margem ${br(pairs.margin, 3)}`}`];
  for (const cur of ['BRL', 'BOB']) {
    if (!usdt[cur]) continue;
    linhas.push(`USDT em ${cur}: ${br(usdt[cur].mid, 4)}`);
    for (const s of usdt[cur].sources || []) linhas.push(`▫️ ${escapeHtml(s.exchange)}: ${br(s.buy, 4)} / ${br(s.sell, 4)}`);
  }
  return `${x.join('\n')}\n${recolhido('De onde vem', linhas)}`;
}

// r = resultado do withProfit (cambios.service), com os preços USDT de agora
function lucro(r) {
  const preco = (c) => br(r.currency_received === c ? r.usdt_price_received : r.usdt_price_delivered, 4);
  return [
    `${r.profit_usdt >= 0 ? '📈 Lucro' : '📉 <b>PREJUÍZO</b>'} de <b>${fmtMoney(Math.abs(r.profit_brl))}</b> (${br(r.margin * 100)}%)`,
    `<b>${fmtMoney(r.amount_received, r.currency_received)}</b> ➜ <b>${fmtMoney(r.amount_delivered, r.currency_delivered)}</b>`,
    '<i>Simulação com o preço de agora, nada foi registrado.</i>',
    recolhido('A conta', [
      `Recebe ${br(r.received_usdt)} USDT, entrega ${br(r.delivered_usdt)} USDT: ${r.profit_usdt < 0 ? '-' : '+'}${br(Math.abs(r.profit_usdt))} USDT`,
      `Pelo mercado seria ${fmtMoney(r.market_delivery, r.currency_delivered)}`, `USDT/BRL ${preco('BRL')} · USDT/BOB ${preco('BOB')}`,
    ]),
  ].join('\n');
}

module.exports = { loginAttempt, accessGranted, startup, cambio, lucro };
