// cartao ascii do relatorio: lucro grande, entradas e saidas, e barrinha por dia na semana/mes
const { line, top, mid, bottom, wrapPre } = require('../telegram/format/base');

const W = 30;
const num = (v) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const br = (iso) => iso.split('-').reverse().join('/');
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

// "Rotulo ........ valor" ocupando a linha toda
const par = (rot, val) => line(`${rot} ${'.'.repeat(Math.max(1, W - rot.length - val.length - 4))} ${val}`, 'left');

// barra de lucro de cada dia, proporcional ao melhor dia
function barras(porDia) {
  const dias = Object.keys(porDia).sort();
  if (dias.length < 2) return [];
  const max = Math.max(...dias.map((d) => Math.abs(porDia[d])), 1);
  return dias.map((d) => {
    const v = porDia[d];
    const n = Math.round((Math.abs(v) / max) * 9);
    const dow = DIAS[new Date(`${d}T00:00:00Z`).getUTCDay()];
    const barra = (v < 0 ? '░' : '█').repeat(n).padEnd(9);
    return line(`${dow} ${d.slice(8)} ${barra} ${Math.round(v).toLocaleString('pt-BR').padStart(7)}`, 'left');
  });
}

function arte(g) {
  const { p, totais: t } = g;
  const quando = p.desde === p.hasta ? br(p.desde) : `${br(p.desde).slice(0, 5)} a ${br(p.hasta)}`;
  const sinal = t.lucroBrl < 0 ? '-' : '+';
  const l = [
    top(),
    line(`$$  RELATORIO ${p.nome.toUpperCase().replace('DO ', '').replace('DA ', '')}  $$`),
    line(quando),
    mid(),
    line(),
    line(`LUCRO ${sinal} R$ ${num(Math.abs(t.lucroBrl))}`),
    line(`≈ ${num(t.lucroUsdt)} USDT`),
    line(),
    mid(),
    par('Câmbios', String(t.cambios)),
    ...(t.parcelados ? [par('  parcelados', String(t.parcelados))] : []),
    par('Pendentes', String(t.pendentes)),
    par('Lançamentos', String(t.lancamentos)),
    mid(),
    par('Bs entrou', num(t.bobIn)),
    par('Bs saiu', num(t.bobOut)),
    par('R$ entrou', num(t.brlIn)),
    par('R$ saiu', num(t.brlOut)),
  ];
  const b = barras(t.porDia);
  if (b.length) l.push(mid(), line('LUCRO POR DIA (R$)'), ...b);
  l.push(bottom());
  return l.join('\n');
}

function mensagem(g) {
  if (g.vazio) return `📊 <b>Relatório ${g.p.nome}</b>\n\nSem lançamentos guardados de ${br(g.p.desde)} a ${br(g.p.hasta)} ainda.`;
  const obs = g.totais.pendentes ? `\n⚠️ ${g.totais.pendentes} lançamento(s) sem par: confira a aba <b>Pendientes</b> do Excel.` : '';
  return wrapPre(`📊 <b>Relatório ${g.p.nome}</b>`, arte(g), obs.trim());
}

module.exports = { arte, mensagem };
