// cartao do resumo de lucro do dia
const { escapeHtml, card, wrapPre } = require('./base');

const br = (v, d = 2) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const day = (d) => d.toLocaleDateString('pt-BR', { timeZone: 'America/Campo_Grande' });
const who = (r) => (r.client.length > 12 ? r.client.slice(0, 12) : r.client);

function dailyReport(t, automatic = false) {
  if (!t.count && !t.pixCount) {
    return `📒 <b>Resumo de ${escapeHtml(day(t.day))}</b>\nNenhum câmbio registrado hoje.`;
  }
  const ganho = t.profitUsdt >= 0;
  const list = [
    ['Cambios', `${t.count}${t.pending ? ` (${t.pending} sem entrega)` : ''}`],
    ['Recebeu', `Bs ${br(t.bob)}${t.brl ? ` + R$ ${br(t.brl)}` : ''}`],
  ];
  list.push(['Pix bot', `${t.pixCount} · R$ ${br(t.pixTotal)}`]);
  if (t.best) list.push(['Melhor', `${who(t.best)} +R$ ${br(t.best.profit_brl)}`]);
  if (t.worst && t.worst !== t.best) list.push(['Pior', `${who(t.worst)} R$ ${br(t.worst.profit_brl)}`]);
  if (t.losses) list.push(['Prejuizo', `${t.losses} cambio(s)`]);

  const art = card(
    ['$$$  LUCRO DO DIA  $$$', day(t.day)],
    [`${ganho ? '+' : '-'} R$ ${br(Math.abs(t.profitBrl))}`, `${br(t.profitUsdt)} USDT`],
    list
  );
  const title = automatic ? '🌙 <b>Fechamento do dia</b>' : '📒 <b>Lucro de hoje até agora</b>';
  const extra = t.pending ? '<i>Câmbios sem valor entregue não entram no lucro.</i>' : '';
  return wrapPre(title, art, extra);
}

module.exports = { dailyReport };
