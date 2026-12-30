// quanto o cambio andou e o movimento do dolar em 24h
const { recolhido } = require('../format/base');

const n = (v, d = 4) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const sinal = (v) => `${v > -0.00005 ? '+' : '-'}${n(Math.abs(v))}`;
const NIVEL = '▁▂▃▄▅▆▇█';

// cada coluna e uma hora, quanto mais alta mais caro o dolar
function grafico(valores, moeda) {
  if (valores.length < 2) return [];
  const max = Math.max(...valores);
  const min = Math.min(...valores);
  const barras = valores.map((v) => NIVEL[max === min ? 0 : Math.round(((v - min) / (max - min)) * 7)]).join('');
  return [`USDT em ${moeda}, 24h: ${n(min)} a ${n(max)}`, barras];
}

// quanto cada moeda puxou: as duas partes somam a mudanca toda
function puxou(a, b) {
  const BOB = (b.BOB.mid - a.BOB.mid) / a.BRL.mid;
  return { BOB, BRL: b.mid - a.mid - BOB };
}

function titulo(ref, m) {
  const d = m.mid - ref.mid;
  if (Math.abs(d) < 0.00005) return `💱 <b>Mercado em ${n(m.mid)}</b>`;
  return `${d > 0 ? '📈 <b>Câmbio subiu' : '📉 <b>Câmbio caiu'} ${n(Math.abs(d))}</b>\nMercado: ${n(ref.mid)} ➜ <b>${n(m.mid)}</b>`;
}

// o motivo e o grafico ficam recolhidos, abre quem quiser
function detalhes(ref, m, serie, motivos) {
  const p = puxou(ref, m);
  const agora = (moeda) => [...serie[moeda], m[moeda].mid].slice(-24); // a ultima coluna e agora
  return recolhido('Por que mudou', [
    ...['BOB', 'BRL'].map((c) => `USDT em ${c}: ${n(ref[c].mid)} ➜ ${n(m[c].mid)} (puxou ${sinal(p[c])})`),
    ...motivos, ...grafico(agora('BOB'), 'BOB'), ...grafico(agora('BRL'), 'BRL'),
  ]);
}

module.exports = { titulo, detalhes };
