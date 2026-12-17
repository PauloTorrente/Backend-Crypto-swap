// relatorio em ascii: quanto o cambio andou e o grafico do dolar
const { card, wrapPre } = require('../format');
const { line, mid } = require('../format/base');

const ALTURA = 5;
const n = (v, d = 4) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const sinal = (v) => `${v > -0.00005 ? '+' : '-'}${n(Math.abs(v))}`;

// cada coluna e uma hora, quanto mais # mais caro o dolar
function grafico(valores, moeda) {
  if (valores.length < 2) return [line(`DOLAR EM ${moeda}`), line('ainda sem historico')];
  const max = Math.max(...valores);
  const min = Math.min(...valores);
  const alto = valores.map((v) => (max === min ? 1 : 1 + Math.round(((v - min) / (max - min)) * (ALTURA - 1))));
  const linhas = [];
  for (let h = ALTURA; h >= 1; h--) linhas.push(line(alto.map((a) => (a >= h ? '#' : ' ')).join('').padEnd(24)));
  return [line(`DOLAR EM ${moeda} (24H)`), line(`max ${n(max)}`), ...linhas, line(`min ${n(min)}`)];
}

// quanto cada moeda puxou: as duas partes somam a mudanca toda
function puxou(a, b) {
  const BOB = (b.BOB.mid - a.BOB.mid) / a.BRL.mid;
  return { BOB, BRL: b.mid - a.mid - BOB };
}

function relatorio(ref, m, serie) {
  const d = m.mid - ref.mid;
  const p = puxou(ref, m);
  const seta = d > 0 ? '/\\' : '\\/';
  const caixa = card([`${seta}  CAMBIO ${d > 0 ? 'SUBIU' : 'CAIU'}  ${seta}`], [`${n(ref.mid)} -> ${n(m.mid)}`, sinal(d)], [
    ['USDT/BOB', `${n(ref.BOB.mid)} -> ${n(m.BOB.mid)}`], ['  puxou', sinal(p.BOB)],
    ['USDT/BRL', `${n(ref.BRL.mid)} -> ${n(m.BRL.mid)}`], ['  puxou', sinal(p.BRL)],
  ]).split('\n');
  const fundo = caixa.pop();
  const agora = (moeda) => [...serie[moeda], m[moeda].mid].slice(-24); // a ultima coluna e agora
  const tudo = [...caixa, mid(), ...grafico(agora('BOB'), 'BOB'), mid(), ...grafico(agora('BRL'), 'BRL'), fundo];
  return wrapPre(`${d > 0 ? '📈' : '📉'} <b>O câmbio ${d > 0 ? 'SUBIU' : 'CAIU'} ${n(Math.abs(d))}</b>`, tudo.join('\n'));
}

module.exports = { relatorio };
