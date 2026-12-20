// cartao ascii da custodia: total em usdt, cada conta convertida e a variacao contra ontem
const { line, top, mid, bottom, wrapPre } = require('../telegram/format/base');

const W = 30;
const num = (v, d = 2) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const SIMBOLO = { BOB: 'Bs', BRL: 'R$', USDT: '₮' };
const par = (esq, dir) => line(`${esq} ${'.'.repeat(Math.max(1, W - esq.length - dir.length - 4))} ${dir}`, 'left');
const quando = (d) => new Date(new Date(d).getTime() - 4 * 3600000).toISOString().slice(0, 16).replace(/(\d+)-(\d+)-(\d+)T/, '$3/$2/$1 ');

function arte(c, totalOntem) {
  const l = [top(), line('₮  CUSTODIA EM USDT  ₮'), line(quando(c.em)), mid(), line(), line(`TOTAL ${num(c.total)} USDT`)];
  if (c.totalBrl) l.push(line(`≈ R$ ${num(c.totalBrl)}`));
  l.push(line(), mid());
  for (const x of c.linhas) {
    const nome = x.conta.replace('Banco Económico', 'Banco Econ.').replace('GOWD (PAYMENT)', 'GOWD').replace('GOWD (ADMINISTRATIVE)', 'GOWD Adm').slice(0, 13);
    if (x.erro) { l.push(par(nome, 'indisponível')); continue; }
    l.push(par(nome, `${SIMBOLO[x.moeda] || x.moeda} ${num(x.saldo)}`));
    const pct = x.pct === null ? '' : `${num(x.pct * 100, 1)}%`;
    l.push(par(x.moeda === 'USDT' ? '  já em USDT' : `  = ${num(x.usdt)} USDT`, pct));
  }
  l.push(mid(), line(`1 USDT = Bs ${num(c.preco.BOB)} · R$ ${num(c.preco.BRL)}`, 'left'));
  if (totalOntem) {
    const d = c.total - totalOntem;
    l.push(line(`Ontem: ${num(totalOntem)} USDT`, 'left'), line(`Variação: ${d < 0 ? '-' : '+'} ${num(Math.abs(d))} USDT ${d < 0 ? '▼' : '▲'}`, 'left'));
  }
  l.push(bottom());
  return l.join('\n');
}

function mensagem(c, totalOntem) {
  const falhas = c.linhas.filter((x) => x.erro).map((x) => `⚠️ ${x.conta}: não consegui ler o saldo (fica fora do total).`);
  const manuais = c.linhas.some((x) => String(x.origem).startsWith('manual')) ? '' : '\n💡 Conta que o bot não lê: <code>/custodia ajustar binance 1200 usdt</code>';
  return wrapPre('📦 <b>Custódia em USDT</b>', arte(c, totalOntem), [...falhas, manuais.trim()].filter(Boolean).join('\n'));
}

module.exports = { arte, mensagem };
