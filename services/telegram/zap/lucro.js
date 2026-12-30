// linha de lucro do cartao do pedido, so a equipe ve
const exchange = require('../../../api/exchange/exchange.service');
const Cambio = require('../../../api/cambios/cambios.model');
const { withProfit } = require('../../../api/cambios/cambios.service');
const { PixOrder } = require('../pix/orders');
const { fmtMoney } = require('../format/base');

const MOSTRA = ['REVISAO', 'PAGAR', 'RECEBIDO', 'PAGANDO', 'CONCLUIDO'];

// o cambio ja registrado vale mais que a conta de agora
async function registrado(p) {
  const o = p.pix_order_id && (await PixOrder.findByPk(p.pix_order_id));
  const c = o && o.cambio_id && (await Cambio.findByPk(o.cambio_id));
  return c ? withProfit(c) : null;
}

// mesma conta do cambio registrado, com o mercado de agora
async function previsto(p) {
  const u = await exchange.getUsdtPrices();
  const [entra, sai] = p.recebe === 'BOB' ? ['BOB', 'BRL'] : ['BRL', 'BOB'];
  const v = { BOB: Number(p.bob), BRL: Number(p.brl) };
  return withProfit({
    currency_received: entra, amount_received: v[entra], usdt_price_received: u[entra].mid,
    currency_delivered: sai, amount_delivered: v[sai], usdt_price_delivered: u[sai].mid,
  });
}

function deCambio(r, previsto = false) {
  if (!Number.isFinite(r.profit_brl)) return '';
  const nome = r.profit_brl < 0 ? '📉 Prejuízo' : '📈 Lucro';
  return ` · ${nome}${previsto ? ' previsto' : ''} <b>${fmtMoney(Math.abs(r.profit_brl))}</b> (${(r.margin * 100).toFixed(2).replace('.', ',')}%)`;
}

async function calcular(p) {
  const real = p.status === 'CONCLUIDO' ? await registrado(p) : null;
  const r = real || (await previsto(p));
  if (!Number.isFinite(r.profit_brl)) return '';
  return deCambio(r, p.status !== 'CONCLUIDO');
}

// sem cotacao ou demorando, o cartao sai sem o lucro
async function linha(p, ms = 4000) {
  if (!MOSTRA.includes(p.status) || !(Number(p.bob) > 0 && Number(p.brl) > 0)) return '';
  let t;
  const limite = new Promise((ok) => { t = setTimeout(ok, ms, ''); });
  const conta = calcular(p).catch((err) => { console.error(`⚠️ Lucro do pedido #${p.id}:`, err.message); return ''; });
  return Promise.race([conta, limite]).finally(() => clearTimeout(t));
}

module.exports = { linha, deCambio };
