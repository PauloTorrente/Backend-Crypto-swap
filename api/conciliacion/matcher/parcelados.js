// cambios parcelados: o que sobrou pendente, um lancamento de um lado contra 2 a 4 do outro (qualquer conta e nome)
// ex: cliente mandou Bs 87.500 e recebeu R$ 29.800 no picpay + R$ 11.570 na gowd
const { dayKey, round } = require('../conciliacion.util');
const { nameSimilarity } = require('./nomes');

const MAX_PARTES = 4;
const MAX_CANDIDATOS = 14; // os mais perto no horario, senao a combinacao explode
const JANELA_H = 12; // partes ate 12 h antes ou depois do lancamento principal
const MARGEM = { min: -0.005, max: 0.045, alvo: 0.02 }; // mais apertada que a do par normal: soma solta casa por acaso

function perna(txs) {
  const t0 = [...txs].sort((a, b) => a.date - b.date)[0];
  return {
    txs, ids: txs.map(t => t.id), currency: t0.currency,
    amount: round(txs.reduce((s, t) => s + t.amount, 0)),
    date: t0.date, day: dayKey(t0.date), time: t0.hasTime ? t0.date : t0.estDate || null,
    tokens: t0.tokens, counterparty: t0.counterparty
  };
}

// todas as combinacoes de k itens da lista
function* combinacoes(lista, k, ini = 0, atual = []) {
  if (atual.length === k) return yield atual;
  for (let i = ini; i <= lista.length - (k - atual.length); i++) yield* combinacoes(lista, k, i + 1, [...atual, lista[i]]);
}

const horas = (a, b) => (a && b ? Math.abs(a - b) / 3600000 : null);

// melhor grupo de partes pra um lancamento principal; null se nenhum fecha na margem
function melhorGrupo(p, livres, priceOf, idf) {
  const entra = p.amount > 0;
  const pTime = p.hasTime ? p.date : p.estDate || null;
  const opostos = livres
    .filter(t => t.currency !== p.currency && Math.sign(t.amount) !== Math.sign(p.amount))
    .filter(t => Math.abs(new Date(dayKey(t.date)) - new Date(dayKey(p.date))) <= 86400000)
    .filter(t => { const h = horas(pTime, t.hasTime ? t.date : null); return h === null || h <= JANELA_H; })
    .sort((a, b) => (horas(pTime, a.date) ?? 99) - (horas(pTime, b.date) ?? 99))
    .slice(0, MAX_CANDIDATOS);
  if (opostos.length < 2) return null;

  const qP = priceOf(p.currency, dayKey(p.date), pTime);
  if (!qP) return null;
  let melhor = null;
  for (let k = 2; k <= Math.min(MAX_PARTES, opostos.length); k++) {
    for (const grupo of combinacoes(opostos, k)) {
      const outra = perna(grupo);
      const qO = priceOf(outra.currency, dayKey(p.date), pTime || outra.time);
      if (!qO) continue;
      const [inn, out, pIn, pOut] = entra ? [p.amount, outra.amount, qP.price, qO.price] : [outra.amount, p.amount, qO.price, qP.price];
      const margem = (inn / pIn - -out / pOut) / (inn / pIn);
      if (margem < MARGEM.min || margem > MARGEM.max) continue;
      const nome = Math.max(...grupo.map(t => nameSimilarity(p.tokens, t.tokens, idf)));
      const gap = Math.max(...grupo.map(t => horas(pTime, t.hasTime ? t.date : null) ?? 6));
      const score = 1 - Math.abs(margem - MARGEM.alvo) / 0.03 + 2 * nome + 0.5 * Math.max(0, 1 - gap / 6) - 0.2 * (k - 2);
      if (!melhor || score > melhor.score) {
        melhor = { grupo, outra, margem, nome, gap, score, pIn, pOut, fonte: [...new Set([qP.source, qO.source])].join(' / ') };
      }
    }
  }
  return melhor;
}

// livres: lancamentos pendentes depois do par normal. Devolve candidatos no mesmo formato do scorePairs
function buscarParcelados(livres, priceOf, idf) {
  const usados = new Set();
  const achados = [];
  // do maior pro menor: o lancamento grande e o que costuma ser dividido
  const principais = [...livres].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  for (const p of principais) {
    if (usados.has(p.id)) continue;
    const disponiveis = livres.filter(t => t !== p && !usados.has(t.id));
    const m = melhorGrupo(p, disponiveis, priceOf, idf);
    if (!m || m.score < 0.5) continue;
    const pLeg = perna([p]);
    const [inn, out] = p.amount > 0 ? [pLeg, m.outra] : [m.outra, pLeg];
    [p, ...m.grupo].forEach(t => usados.add(t.id));
    achados.push({
      in: inn, out, margin: m.margem, name: m.nome, marginFit: Math.max(0, 1 - Math.abs(m.margem - MARGEM.alvo) / 0.03),
      days: 0, gapHours: m.gap, anonymous: false, score: m.score, rivals: 0,
      priceIn: m.pIn, priceOut: m.pOut, priceSource: m.fonte,
      partes: m.grupo.length
    });
  }
  return { achados, usados };
}

module.exports = { buscarParcelados, MARGEM };
