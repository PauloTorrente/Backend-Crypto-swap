// texto do relatorio: lucro, entradas e saidas, e o lucro de cada dia recolhido
const { fmtMoney, recolhido } = require('../telegram/format/base');

const br = (iso) => iso.split('-').reverse().join('/');
const quando = (p) => (p.desde === p.hasta ? br(p.desde) : `${br(p.desde).slice(0, 5)} a ${br(p.hasta)}`);
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const usdt = (v) => `${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT`;
const val = (v) => `${v < 0 ? '-' : '+'} ${fmtMoney(Math.abs(v))}`;

function porDia(dias) {
  const datas = Object.keys(dias).sort();
  if (datas.length < 2) return '';
  return `\n${recolhido('Lucro por dia', datas.map((d) => `${DIAS[new Date(`${d}T00:00:00Z`).getUTCDay()]} ${d.slice(8)}: ${val(dias[d])}`))}`;
}

function mensagem(g) {
  const titulo = `📊 <b>Relatório ${g.p.nome}</b> · ${quando(g.p)}`;
  if (g.vazio) return `${titulo}\nSem lançamentos guardados ainda.`;
  const t = g.totais;
  const x = [
    titulo,
    `${t.lucroBrl < 0 ? '📉 Prejuízo' : '📈 Lucro'} <b>${fmtMoney(Math.abs(t.lucroBrl))}</b> (${usdt(t.lucroUsdt)})`,
    '',
    `💱 ${t.cambios} câmbios${t.parcelados ? ` (${t.parcelados} parcelados)` : ''} · ${t.lancamentos} lançamentos`,
    `Bs: entrou ${fmtMoney(t.bobIn, 'BOB')}, saiu ${fmtMoney(t.bobOut, 'BOB')}`,
    `R$: entrou ${fmtMoney(t.brlIn)}, saiu ${fmtMoney(t.brlOut)}`,
  ];
  if (t.pendentes) x.push(`⚠️ <b>${t.pendentes} sem par</b>: veja a aba Pendientes do Excel`);
  return x.join('\n') + porDia(t.porDia);
}

// legenda da imagem: so o lucro e o que precisa de atencao
const legenda = (g) => mensagem(g).split('\n').filter((l, i) => i < 2 || l.startsWith('⚠️')).join('\n');

module.exports = { mensagem, legenda };
