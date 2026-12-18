// valida as ordens P2P: banco <-> exchange (o dinheiro tem que estar no extrato) e exchange <-> mercado (preco da hora)
const { BANKS, EXCHANGE_NAMES } = require('./conciliacion.config');
const { dayKey, round } = require('./conciliacion.util');
const { coverage, marketPrice, ligacoesPorOrdem, medianaPropria } = require('./validacion/apoio');
const { canceladasComMovimento, resumo } = require('./validacion/resumo');

const DEFAULTS = {
  marketTolerance: 0.005, // desvio desfavorável aceito frente ao mercado (0,5%)
  ownTolerance: 0.01, // frente à mediana das próprias ordens, que é menos precisa
  marketMaxMinutes: 30, // cotação do histórico até 30 min da ordem
  ownWindowHours: 2, // mediana das ordens até 2 h antes/depois (o preço anda durante o dia)
  p2pMaxHours: 3,
  useLinked: true
};

const fmtDay = day => day.split('-').reverse().slice(0, 2).join('/');

function validate(parsed, result, options = {}) {
  const cfg = { ...DEFAULTS, ...options };
  const { bank, p2p, linked = new Map(), market = {} } = parsed;
  const missingSheets = coverage(bank);
  const byOrder = ligacoesPorOrdem(result, bank, p2p, linked, cfg.useLinked);
  const txById = new Map(bank.map(t => [t.id, t]));
  const done = p2p.filter(o => o.status === 'Completado');
  const marketOf = marketPrice(market, medianaPropria(done, cfg), cfg);

  const ordenes = done.map(o => {
    const day = dayKey(o.date);
    const match = byOrder.get(o.id);
    const hasStatement = Object.values(BANKS).some(b => b.currency === o.currency);
    const missing = hasStatement ? missingSheets(o.currency, day) : [];

    let banco_estado;
    let banco_detalle = '';
    if (match?.banks.length) {
      banco_estado = 'Conciliada';
      const txs = match.banks.map(id => txById.get(id)).filter(Boolean);
      const withTime = txs.find(t => t.hasTime);
      const minutes = withTime ? Math.round((withTime.date - o.date) / 60000) : null;
      banco_detalle = [match.como, minutes !== null && `${minutes >= 0 ? '+' : ''}${minutes} min`].filter(Boolean).join(', ');
    } else if (!hasStatement) {
      banco_estado = 'Otra moneda';
      banco_detalle = `${o.currency}: sin extracto bancario en esa moneda`;
    } else if (missing.length) {
      banco_estado = 'Falta extracto';
      banco_detalle = `${missing.join(', ')} sin datos del ${fmtDay(day)}`;
    } else {
      banco_estado = 'Sin movimiento en banco';
      banco_detalle = `ningún ${o.side === 'Compra' ? 'débito' : 'crédito'} de ${o.amount} ${o.currency} cerca de la hora de la orden`;
    }

    const ref = marketOf(o);
    let mercado_estado = 'Sin cotización';
    let desvio = null;
    let costo = null;
    if (ref) {
      // Positivo = peor que el mercado: compra más cara o venta más barata
      desvio = o.side === 'Compra' ? o.price / ref.price - 1 : 1 - o.price / ref.price;
      costo = o.usdt * desvio;
      mercado_estado = desvio > ref.tolerance ? 'Desfavorable' : desvio < -3 * ref.tolerance ? 'Revisar (muy distinto)' : 'OK';
    }

    return {
      ref: `${o.sheet}!B${o.row}`,
      id: o.id,
      exchange: EXCHANGE_NAMES[o.sheet] || o.sheet,
      orden: o.order,
      fecha: o.date.toISOString(),
      tipo: o.side,
      moneda: o.currency,
      monto: o.amount,
      precio: o.price,
      usdt: o.usdt,
      comision: o.fee ?? null,
      contraparte: o.counterparty,
      banco: match?.banks.join('+') || null,
      banco_estado,
      banco_detalle,
      mercado: ref ? round(ref.price, 4) : null,
      mercado_fuente: ref?.source || null,
      desvio: round(desvio, 5),
      costo_usdt: round(costo),
      mercado_estado
    };
  });

  const canceladas = canceladasComMovimento(p2p, result, txById, cfg);
  return { resumen: resumo(ordenes, canceladas), ordenes, canceladas };
}

module.exports = { validate, DEFAULTS };
