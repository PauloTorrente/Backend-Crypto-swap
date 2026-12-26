// monta os comprovantes do pix que saiu, a partir do cambio registrado
const { comprovanteCambio, comprovanteCambioValores, serve } = require('../../receipt.cambio');
const { PixOrder } = require('../pix/orders');
const Cambio = require('../../../api/cambios/cambios.model');

// p = payload do webhook da gowd; retorna as 2 versoes (usdt e cambio) ou null
async function pngsDoPix(p) {
  const o = p && p.id ? await PixOrder.findOne({ where: { gowd_id: p.id } }) : null;
  if (!o || !o.cambio_id) return null;
  const c = await Cambio.findByPk(o.cambio_id);
  if (!serve(c)) return null;
  const client = { name: o.client_name, e2e: p.endToEndId, para: p.receiver, codigo: o.client_kind === 'KYC' ? String(o.client_code || '').replace(/\.0+$/, '') : null };
  return { usdt: comprovanteCambio(c, client), cambio: comprovanteCambioValores(c, client) };
}

module.exports = { pngsDoPix };
