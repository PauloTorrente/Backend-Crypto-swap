// o comprovante do pix enviado tambem vai pro cliente no whatsapp, se o pedido veio de la
const zap = require('./api');
const t = require('./textos');
const pix = require('../telegram/pix');
const { Contato, Pedido, ensure } = require('./contatos');

// gp = payload do webhook da gowd; acha o pedido do zap ligado a esse pix. tipo = legenda
async function aoCliente(gp, png, tipo = 'comprovante') {
  await ensure();
  // o code enviado pra gowd e o uuid do pix; nos retries vem uuid-2, uuid-3
  const m = String(gp.code || '').match(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  const base = m ? m[0] : null;
  let p = base ? await Pedido.findOne({ where: { pix_order_id: base } }) : null;
  if (!p && gp.id) { // sem code, tenta pelo id da gowd que guardamos no pedido do pix
    const o = await pix.PixOrder.findOne({ where: { gowd_id: gp.id } });
    if (o) p = await Pedido.findOne({ where: { pix_order_id: o.id } });
  }
  if (!p) return false; // pix nao veio do whatsapp
  const c = await Contato.findByPk(p.contato_id);
  if (!c || !c.telefone || !zap.configured() || !zap.liberado(c.telefone)) return false;
  await zap.imagem(c, png, t.de(c)[tipo] || t.de(c).comprovante);
  return true;
}

// comprovante pro cliente de um pedido ja conhecido (ex: bolivianos pagos na mao)
async function doPedido(p, png, tipo) {
  const c = await Contato.findByPk(p.contato_id);
  if (!c || !c.telefone || !zap.configured() || !zap.liberado(c.telefone)) return false;
  await zap.imagem(c, png, t.de(c)[tipo] || t.de(c).comprovante);
  return true;
}

module.exports = { aoCliente, doPedido };
