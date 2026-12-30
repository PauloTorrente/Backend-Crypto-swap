// o que vai em cada painel: fechamento do dia, relatorio, dre e cambio
const { painel } = require('./painel');

const n = (v, d = 2, max = d) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: max });
const reais = (v) => `${v < 0 ? '- ' : ''}R$ ${n(Math.abs(v))}`;
const bs = (v) => `Bs ${n(v)}`;
const br = (iso) => iso.split('-').reverse().join('/');
const limpo = (t) => String(t || '').split(' · ').pop().replace(/[^\p{Script=Latin}\p{M}\p{N} .,'&()-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 32) || 'Sem nome';
const lucro = (v) => ({ selo: v < 0 ? 'Prejuízo' : 'Lucro', ruim: v < 0, destaque: reais(Math.abs(v)) });
const INTERNO = 'Uso interno da equipe Don Juan';
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

// t = dayTotals
function dia(t, fechamento) {
  const rows = [['Câmbios', String(t.count)], ['Recebido em bolivianos', bs(t.bob)]];
  if (t.brl) rows.push(['Recebido em reais', reais(t.brl)]);
  rows.push(['Pix enviados', `${t.pixCount} · ${reais(t.pixTotal)}`]);
  const nomes = [];
  if (t.best) nomes.push([`Melhor: ${limpo(t.best.client)}`, reais(t.best.profit_brl)]);
  if (t.losses) nomes.push([`Pior: ${limpo(t.worst.client)}`, reais(t.worst.profit_brl)]);
  return painel({
    titulo: fechamento ? 'Fechamento do dia' : 'Resultado do dia', ...lucro(t.profitBrl),
    sub: `${t.day.toLocaleDateString('pt-BR', { timeZone: 'America/Campo_Grande', day: '2-digit', month: 'long', year: 'numeric' })} · ${n(t.profitUsdt)} USDT`,
    blocos: [{ titulo: 'Movimento', rows }, ...(nomes.length ? [{ titulo: 'Destaques', rows: nomes }] : [])], rodape: INTERNO,
  });
}

const quando = (p) => (p.desde === p.hasta ? br(p.desde) : `${br(p.desde)} a ${br(p.hasta)}`);

// g = relatorio pronto do montar.js
function relatorio({ p, totais: t }) {
  const datas = Object.keys(t.porDia).sort();
  const curto = datas.length <= 7;
  const dias = datas.map((d) => ({ valor: t.porDia[d], rotulo: curto ? `${DIAS[new Date(`${d}T00:00:00Z`).getUTCDay()]} ${d.slice(8)}` : d.slice(8) }));
  return painel({
    titulo: `Relatório ${p.nome}`, ...lucro(t.lucroBrl), sub: `${quando(p)} · ${n(t.lucroUsdt)} USDT`,
    blocos: [
      ...(dias.length > 1 ? [{ titulo: 'Lucro por dia, em reais', dias }] : []),
      { titulo: 'Contas', rows: [['Bolivianos que entraram', bs(t.bobIn)], ['Bolivianos que saíram', bs(t.bobOut)], ['Reais que entraram', reais(t.brlIn)], ['Reais que saíram', reais(t.brlOut)]] },
      { titulo: 'Conferência', rows: [['Câmbios', String(t.cambios)], ['Lançamentos', String(t.lancamentos)], ['Sem par', String(t.pendentes)]] },
    ], rodape: INTERNO,
  });
}

// d = numeros do dre.bot.js
function dre(d) {
  return painel({
    titulo: 'DRE em USDT', ...lucro(d.receita - d.custo), sub: `${quando(d.p)}${d.receita ? ` · margem de ${n(((d.receita - d.custo) / d.receita) * 100)}%` : ''}`,
    blocos: [
      { titulo: 'Resultado', rows: [['Receita', reais(d.receita)], ['Custo', reais(d.custo)], ['Operações', String(d.operacoes)]] },
      { titulo: 'USDT', rows: [['Recebido', n(d.entrou)], ['Entregue', n(d.saiu)], ['Saldo', n(d.entrou - d.saiu)]] },
    ], rodape: INTERNO,
  });
}

// este pode ir pro cliente: sem mercado nem comissao
function cambio(x) {
  const valores = [100, 500, 1000];
  const hora = new Date().toLocaleString('pt-BR', { timeZone: 'America/La_Paz', dateStyle: 'short', timeStyle: 'short' });
  return painel({
    titulo: 'Bolivianos e reais', selo: 'Câmbio de hoje', destaque: `R$ 1 = Bs ${n(x.BRL_BOB, 2, 4)}`, sub: `${hora}, hora da Bolívia`,
    blocos: [
      { titulo: 'De reais para bolivianos', rows: valores.map((v) => [`Você envia ${reais(v)}`, `Recebe ${bs(v * x.BRL_BOB)}`]) },
      { titulo: `De bolivianos para reais · Bs ${n(x.BOB_BRL, 2, 4)} = R$ 1`, rows: valores.map((v) => [`Você envia ${bs(v)}`, `Recebe ${reais(v / x.BOB_BRL)}`]) },
    ], rodape: 'Valores sujeitos a mudança. Confirme antes de enviar.',
  });
}

module.exports = { dia, relatorio, dre, cambio };
