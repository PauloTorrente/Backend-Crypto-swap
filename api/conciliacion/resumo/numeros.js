const { BANKS } = require('../conciliacion.config');
const { dayKey, sum } = require('../conciliacion.util');
const { DESTINATIONS, matches } = require('./estilo');

function cambioValues(c) {
  const receivedUsdt = c.recibido.monto / c.precio_usdt_recibida;
  const deliveredUsdt = c.entregado.monto / c.precio_usdt_entregada;
  const brlPrice = c.recibido.moneda === 'BRL' ? c.precio_usdt_recibida : c.precio_usdt_entregada;
  const bobPrice = c.recibido.moneda === 'BOB' ? c.precio_usdt_recibida : c.precio_usdt_entregada;
  return {
    receivedUsdt,
    profitUsdt: receivedUsdt - deliveredUsdt,
    profitBrl: (receivedUsdt - deliveredUsdt) * brlPrice,
    brlIn: c.recibido.moneda === 'BRL' ? c.recibido.monto : 0,
    brlOut: c.entregado.moneda === 'BRL' ? c.entregado.monto : 0,
    bobPerBrl: bobPrice / brlPrice
  };
}

// numeros calculados em JS: viram o cache das formulas e os dados dos graficos
function numeros(parsed, result, use) {
  const values = result.cambios.map(c => ({ c, ...cambioValues(c) }));
  const days = [...new Set(parsed.bank.map(t => dayKey(t.date)))].sort();
  const daily = days.map(day => {
    const cs = values.filter(v => v.c.fecha === day);
    const txs = parsed.bank.filter(t => dayKey(t.date) === day);
    const pending = txs.filter(t => use.get(t.id) === 'Pendiente').length;
    return {
      day,
      count: cs.length,
      profitUsdt: sum(cs.map(v => v.profitUsdt)),
      profitBrl: sum(cs.map(v => v.profitBrl)),
      brlIn: sum(cs.map(v => v.brlIn)),
      brlOut: sum(cs.map(v => v.brlOut)),
      margin: sum(cs.map(v => v.receivedUsdt)) ? sum(cs.map(v => v.profitUsdt)) / sum(cs.map(v => v.receivedUsdt)) : 0,
      txs: txs.length,
      pending,
      auto: txs.length ? 1 - pending / txs.length : 0,
      rate: cs.length ? sum(cs.map(v => v.bobPerBrl)) / cs.length : null
    };
  });
  let acc = 0;
  for (const d of daily) d.cumulative = acc += d.profitBrl;

  const fees = -sum(parsed.bank.filter(t => BANKS[t.sheet].currency === 'BRL' && use.get(t.id) === 'tarifa').map(t => t.amount));
  const total = {
    profitBrl: sum(values.map(v => v.profitBrl)),
    profitUsdt: sum(values.map(v => v.profitUsdt)),
    brlIn: sum(values.map(v => v.brlIn)),
    brlOut: sum(values.map(v => v.brlOut)),
    margin: sum(values.map(v => v.receivedUsdt)) ? sum(values.map(v => v.profitUsdt)) / sum(values.map(v => v.receivedUsdt)) : 0,
    txs: parsed.bank.length,
    pending: result.pendientes.length
  };
  const byConfidence = ['alta', 'media', 'baixa'].map(level => {
    const vs = values.filter(v => v.c.confianza === level);
    return { level, count: vs.length, profitBrl: sum(vs.map(v => v.profitBrl)) };
  });
  const destinations = DESTINATIONS.map(([label, pattern, color]) => ({
    label,
    pattern,
    color,
    count: parsed.bank.filter(t => matches(use.get(t.id) || '', pattern)).length
  })).filter(d => d.count > 0);
  const clients = [...values.reduce((m, v) => m.set(v.c.cliente, [...(m.get(v.c.cliente) || []), v]), new Map())]
    .map(([name, vs]) => ({ name, count: vs.length, profitBrl: sum(vs.map(v => v.profitBrl)), profitUsdt: sum(vs.map(v => v.profitUsdt)) }))
    .sort((a, b) => b.profitBrl - a.profitBrl)
    .slice(0, 10);
  return { values, days, daily, fees, total, byConfidence, destinations, clients };
}

module.exports = { numeros };
