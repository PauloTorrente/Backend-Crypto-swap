// resumo de lucro do dia
const { escapeHtml, fmtMoney } = require('./base');

const day = (d) => d.toLocaleDateString('pt-BR', { timeZone: 'America/Campo_Grande' });
const nome = (r) => escapeHtml(String(r.client || 'sem nome').split(' · ').pop().slice(0, 40));
const usdt = (v) => `${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT`;
const val = (v) => `${v < 0 ? '-' : '+'} ${fmtMoney(Math.abs(v))}`;

function dailyReport(t, automatic = false) {
  if (!t.count && !t.pixCount) return `📒 <b>Resumo de ${escapeHtml(day(t.day))}</b>\nNenhum câmbio registrado hoje.`;
  const x = [
    `${automatic ? '🌙 <b>Fechamento' : '📒 <b>Hoje até agora'}</b> · ${escapeHtml(day(t.day))}`,
    `${t.profitBrl < 0 ? '📉 Prejuízo' : '📈 Lucro'} <b>${fmtMoney(Math.abs(t.profitBrl))}</b> (${usdt(t.profitUsdt)})`,
    '',
    `💱 ${t.count} ${t.count === 1 ? 'câmbio' : 'câmbios'} · recebeu ${fmtMoney(t.bob, 'BOB')}${t.brl ? ` e ${fmtMoney(t.brl)}` : ''}`,
    `💸 ${t.pixCount} Pix · ${fmtMoney(t.pixTotal)}`,
  ];
  if (t.best) x.push(`🔝 Melhor: ${nome(t.best)} ${val(t.best.profit_brl)}`);
  if (t.losses) x.push(`⚠️ <b>${t.losses} com prejuízo</b>, o pior: ${nome(t.worst)} ${val(t.worst.profit_brl)}`);
  if (t.pending) x.push(`⚠️ ${t.pending} sem valor entregue, fora do lucro`);
  return x.join('\n');
}

// legenda da imagem: so o lucro e o que precisa de atencao
const dailyLegenda = (t, automatic) => dailyReport(t, automatic).split('\n').filter((l, i) => i < 2 || l.startsWith('⚠️')).join('\n');

module.exports = { dailyReport, dailyLegenda };
