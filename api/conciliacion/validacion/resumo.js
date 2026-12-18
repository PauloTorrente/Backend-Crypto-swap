const { EXCHANGE_NAMES } = require('../conciliacion.config');
const { dayKey, round } = require('../conciliacion.util');
const { nameTokens, nicknameMatches } = require('../matcher/nomes');

// ordem cancelada mas com o valor exato no banco: dinheiro pode ter ido sem o USDT voltar
function canceladasComMovimento(p2p, result, txById, cfg) {
  const open = new Map(result.pendientes.map(p => [p.id, txById.get(p.id)]));
  const canceladas = [];
  for (const o of p2p.filter(x => x.status !== 'Completado')) {
    const sign = o.side === 'Compra' ? -1 : 1;
    const hit = [...open.values()].find(t => {
      if (!t || t.currency !== o.currency || Math.sign(t.amount) !== sign || Math.abs(Math.abs(t.amount) - o.amount) > 0.01) return false;
      if (t.hasTime) return Math.abs(t.date - o.date) / 3600000 <= cfg.p2pMaxHours;
      return dayKey(t.date) === dayKey(o.date) && nicknameMatches(o.counterparty, nameTokens(t.counterparty));
    });
    if (!hit) continue;
    open.delete(hit.id);
    canceladas.push({
      ref: `${o.sheet}!B${o.row}`,
      exchange: EXCHANGE_NAMES[o.sheet] || o.sheet,
      orden: o.order,
      fecha: o.date.toISOString(),
      estado: o.status,
      tipo: o.side,
      moneda: o.currency,
      monto: o.amount,
      contraparte: o.counterparty,
      banco: hit.id,
      banco_contraparte: hit.counterparty
    });
  }
  return canceladas;
}

function resumo(ordenes, canceladas) {
  const count = (list, key) => list.reduce((acc, x) => ({ ...acc, [x[key]]: (acc[x[key]] || 0) + 1 }), {});
  const porExchange = {};
  for (const o of ordenes) {
    const e = (porExchange[o.exchange] ||= { ordenes: 0, conciliadas: 0, sin_banco: 0, desfavorables: 0 });
    e.ordenes++;
    if (o.banco_estado === 'Conciliada') e.conciliadas++;
    if (o.banco_estado === 'Sin movimiento en banco') e.sin_banco++;
    if (o.mercado_estado === 'Desfavorable') e.desfavorables++;
  }
  const compared = ordenes.filter(o => o.desvio !== null);
  const loss = compared.filter(o => o.mercado_estado === 'Desfavorable').reduce((s, o) => s + o.costo_usdt, 0);
  return {
    ordenes: ordenes.length,
    banco: count(ordenes, 'banco_estado'),
    canceladas_con_movimiento: canceladas.length,
    mercado: {
      ...count(ordenes, 'mercado_estado'),
      contra_mercado: compared.filter(o => o.mercado_fuente === 'mercado').length,
      contra_mediana: compared.filter(o => o.mercado_fuente !== 'mercado').length,
      costo_desfavorable_usdt: round(loss)
    },
    por_exchange: porExchange
  };
}

module.exports = { canceladasComMovimento, resumo };
