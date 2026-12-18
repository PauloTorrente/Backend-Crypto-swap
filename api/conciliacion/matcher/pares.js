const { dayDiff, round } = require('../conciliacion.util');
const { nameSimilarity, titleCase } = require('./nomes');

function scorePairs(legs, priceOf, idf, cfg) {
  const ins = legs.filter(l => l.amount > 0);
  const outs = legs.filter(l => l.amount < 0);
  const { min, max, target, tolerance } = cfg.margin;
  const candidates = [];

  for (const inn of ins) {
    const quoteIn = priceOf(inn.currency, inn.day, inn.time);
    if (!quoteIn) continue;
    const pIn = quoteIn.price;
    const receivedUsdt = inn.amount / pIn;

    for (const out of outs) {
      if (out.currency === inn.currency) continue;
      const days = dayDiff(inn.day, out.day);
      if (Math.abs(days) > cfg.maxDayDiff) continue;
      // Cotação do momento em que o dinheiro entrou (ou, sem hora, de quando saiu)
      const quoteOut = priceOf(out.currency, inn.day, inn.time || out.time);
      if (!quoteOut) continue;
      const pOut = quoteOut.price;

      const deliveredUsdt = -out.amount / pOut;
      const margin = (receivedUsdt - deliveredUsdt) / receivedUsdt;
      if (margin < min || margin > max) continue;

      if (inn.fila && out.fila) continue;
      const name = nameSimilarity(inn.tokens, out.tokens, idf);
      // pra completar linha da planilha exige nome parecido, o outro lado pode ter sido em dinheiro
      if ((inn.fila || out.fila) && name < 0.2) continue;
      const marginFit = Math.max(0, 1 - Math.abs(margin - target) / tolerance);
      const extraItems = inn.txs.length + out.txs.length - 2;
      // Pernas com hora (real ou estimada) perto uma da outra: até 6 h ainda ajuda
      const gapHours = inn.time && out.time ? Math.abs(out.time - inn.time) / 3600000 : null;
      // Pix anonimo da GOWD: so vale o horario, pagamento sai ate 6 h depois do Pix entrar
      const anonymous = inn.txs.some(t => t.anonymous) || out.txs.some(t => t.anonymous);
      if (anonymous) {
        const [first, second] = inn.txs.some(t => t.anonymous) ? [inn, out] : [out, inn];
        if (!first.time || !second.time) continue;
        const after = (second.time - first.time) / 3600000;
        if (after < -0.5 || after > 6) continue;
      }
      const closeness = gapHours === null ? 0 : Math.max(0, 1 - gapHours / 6);
      const score = marginFit + 2 * name + 0.5 * closeness - 0.25 * Math.abs(days) - 0.15 * extraItems;

      if (score < cfg.minScore) continue;
      const priceSource = [...new Set([quoteIn.source, quoteOut.source])].join(' / ');
      candidates.push({ in: inn, out, margin, name, marginFit, days, gapHours, anonymous, score, priceIn: pIn, priceOut: pOut, priceSource });
    }
  }
  return candidates.sort((a, b) => b.score - a.score);
}

function confidence(c, rivals) {
  if (c.name >= 0.5) return 'alta';
  // Pix anônimo: confiança só pelo horário colado e por não haver outro par disputando
  if (c.anonymous) return c.gapHours !== null && c.gapHours <= 0.25 && rivals < 1 ? 'media' : 'baixa';
  // Nenhum outro par que use algum desses lançamentos chega perto
  const unique = rivals < 1;
  if (c.name >= 0.2 || (unique && c.marginFit >= 0.5)) return 'media';
  return 'baixa';
}

function assign(candidates) {
  const used = new Set();
  const chosen = [];
  for (const c of candidates) {
    const ids = [...c.in.ids, ...c.out.ids];
    if (ids.some(id => used.has(id))) continue;
    ids.forEach(id => used.add(id));
    chosen.push(c);
  }

  // Rivais: outros candidatos que disputam algum dos mesmos lançamentos com pontuação próxima
  for (const c of chosen) {
    const ids = new Set([...c.in.ids, ...c.out.ids]);
    c.rivals = candidates.filter(
      o => o !== c && o.score >= c.score - 0.2 && [...o.in.ids, ...o.out.ids].some(id => ids.has(id))
    ).length;
  }
  return { chosen, used };
}

function legSide(leg) {
  return {
    moneda: leg.currency,
    monto: Math.abs(leg.amount),
    formula: '=' + leg.ids.join('+'),
    lancamentos: leg.txs.map(t => ({ id: t.id, fecha: t.date.toISOString(), monto: t.amount, contraparte: t.counterparty }))
  };
}

function describe(c) {
  // O cliente costuma ser o lado boliviano (quem paga ou recebe em BOB)
  const bobSide = c.in.currency === 'BOB' ? c.in : c.out;
  const reasons = [`margem ${(c.margin * 100).toFixed(2)}%`];
  if (c.name >= 0.5) reasons.push('mesmo nome nos dois extratos');
  else if (c.name > 0) reasons.push('sobrenome em comum');
  if (c.anonymous) reasons.push('Pix sem nome do pagador (GOWD): casado por valor e horário');
  if (c.gapHours !== null && c.gapHours <= 2) reasons.push('horários próximos');
  if (c.days) reasons.push(`${Math.abs(c.days)} dia de diferença`);
  if (c.in.txs.length > 1 || c.out.txs.length > 1) reasons.push('soma de vários lançamentos');
  if (c.rivals) reasons.push(`${c.rivals} alternativa(s) parecida(s)`);

  return {
    fecha: (c.in.day < c.out.day ? c.in : c.out).day,
    cliente: titleCase(bobSide.tokens) || bobSide.counterparty,
    recibido: legSide(c.in),
    entregado: legSide(c.out),
    // Mesmos campos da aba Cambios: G é negativo (saída)
    tasa: round((Math.abs(c.out.amount) / c.in.amount) * 1e4) / 1e4,
    precio_usdt_recibida: Math.round(c.priceIn * 1e4) / 1e4,
    precio_usdt_entregada: Math.round(c.priceOut * 1e4) / 1e4,
    precio_fuente: c.priceSource,
    margen: round(c.margin * 1e4) / 1e4,
    utilidad_usdt: round(c.in.amount / c.priceIn - Math.abs(c.out.amount) / c.priceOut),
    confianza: confidence(c, c.rivals),
    score: round(c.score * 100) / 100,
    motivos: reasons
  };
}

module.exports = { scorePairs, assign, describe };
