// monta os cambios: entrada numa moeda + saida na outra, pontuados por margem, nome e horario
const { nameTokens, nicknameMatches, buildIdf } = require('./matcher/nomes');
const { markExcluded } = require('./matcher/p2p');
const { buildPrices } = require('./matcher/cotacao');
const { buildLegs, partialLegs } = require('./matcher/pernas');
const { scorePairs, assign, describe } = require('./matcher/pares');
const { buscarParcelados } = require('./matcher/parcelados');

const DEFAULTS = {
  ownNames: ['DON JUAN', 'MORENO TORRENTE', 'JOAO SOLUCOES'], // contas da própria empresa
  // Pagamentos a comércios/serviços (não são clientes)
  ignore: ['TELECEL', 'HIPERMAXI', 'QR CENTRAL', 'ADMINISTRADORA DE TARJETAS'],
  useLinked: true, // pula o que a planilha já liga em Cambios/P2P/GASTOS
  minScore: 0.3,
  margin: { min: -0.01, max: 0.06, target: 0.02, tolerance: 0.04 },
  maxLegItems: 5, // máximo de lançamentos somados numa perna
  maxLegSpanHours: 3, // lançamentos com hora só se somam se estiverem perto
  maxDayDiff: 1,
  p2pMaxHours: 3,
  lateHour: 20, // ordem a partir das 20 h: o Pix pode cair no extrato sem hora (FIDU/PICPAY) no dia seguinte
  prices: {}, // cotação de reserva por moeda, quando não houver ordem P2P no período
  maxPriceGapDays: 7, // dia sem cotação usa a do dia mais próximo até essa distância
  manualPrices: {} // { BRL: { '2026-10-01': 5.22 } }: tabela cotacoes_manuais, só para dias sem cotação própria
};

const ANONYMOUS = /^Pagador não identificado/i;

// bank / p2p: saída do parser. Devolve os câmbios sugeridos e o que sobrou para revisar.
function reconcile({ bank, p2p, linked = new Map(), history = {} }, options = {}) {
  const cfg = { ...DEFAULTS, ...options, margin: { ...DEFAULTS.margin, ...options.margin } };
  // Pix sem nome do pagador (Payins da GOWD): casa só por valor e horário, nunca soma com outro
  const txs = bank.map(t => {
    const anonymous = ANONYMOUS.test(t.counterparty);
    return { ...t, anonymous, tokens: anonymous ? [] : nameTokens(t.counterparty), excluded: null };
  });

  // Ordens canceladas ficam só para a validação (não movem dinheiro nem dão cotação)
  const done = p2p.filter(o => (o.status || 'Completado') === 'Completado');
  const priceOf = buildPrices(done, history, cfg);
  const p2pMatches = markExcluded(txs, done, linked, { ...cfg, priceOf });
  const open = txs.filter(t => !t.excluded);
  const idf = buildIdf(open);

  const fixed = cfg.useLinked ? partialLegs(txs, linked) : [];
  const candidates = scorePairs([...buildLegs(open, cfg), ...fixed], priceOf, idf, cfg);
  const { chosen, used } = assign(candidates);

  // segunda passada: o que sobrou pode ser um cambio dividido em varias transferencias
  const { achados, usados } = buscarParcelados(open.filter(t => !used.has(t.id)), priceOf, idf);
  usados.forEach(id => used.add(id));
  const parcelados = achados.map(c => {
    const d = describe(c);
    return { ...d, parcelado: true, confianza: c.name >= 0.5 ? 'media' : 'baixa', motivos: [`câmbio parcelado em ${c.partes} partes`, ...d.motivos] };
  });

  const cambios = chosen
    .filter(c => !c.in.fila && !c.out.fila)
    .map(describe)
    .concat(parcelados)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.recibido.formula.localeCompare(b.recibido.formula));
  const completar = chosen
    .filter(c => c.in.fila || c.out.fila)
    .map(c => {
      const row = c.in.fila || c.out.fila;
      const side = c.in.fila ? 'entregado' : 'recibido';
      const d = describe(c);
      return { fila: row, falta: side, columna: side === 'recibido' ? 'E' : 'G', formula: d[side].formula, ...d };
    })
    .sort((a, b) => a.fila - b.fila);
  const pendientes = open
    .filter(t => !used.has(t.id))
    .map(t => ({ id: t.id, fecha: t.date.toISOString(), moneda: t.currency, monto: t.amount, contraparte: t.counterparty }));

  const excluded = {};
  for (const t of txs) if (t.excluded) excluded[t.excluded] = (excluded[t.excluded] || 0) + 1;

  return {
    resumen: {
      lancamentos: txs.length,
      excluidos: excluded,
      cambios: cambios.length,
      parcelados: parcelados.length,
      completar: completar.length,
      por_confianza: cambios.reduce((acc, c) => ({ ...acc, [c.confianza]: (acc[c.confianza] || 0) + 1 }), {}),
      pendientes: pendientes.length
    },
    cambios,
    completar,
    pendientes,
    p2p: p2pMatches,
    excluidos: txs.filter(t => t.excluded).map(t => ({ id: t.id, motivo: t.excluded }))
  };
}

module.exports = { reconcile, nameTokens, nicknameMatches, DEFAULTS };
