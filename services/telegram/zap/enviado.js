// BRL -> BOB: os bolivianos ja sairam (na mao ou pelo robo): fecha, registra o cambio e manda os comprovantes
const { broadcast } = require('../bot');
const { album } = require('../album');
const { esc } = require('../flow/session');
const { comprovanteCambioValores, serveValores } = require('../../receipt.cambio');
const cambios = require('../../../api/cambios/cambios.service');
const contatos = require('../../zap/contatos');
const pedidos = require('../../zap/pedidos');
const { cartao, nome, mensagens } = require('./cartao');

// comprovante do cambio pro cliente; devolve a imagem pra ir no album da equipe
async function comprovanteBob(p, r, c) {
  let png = null;
  try { png = serveValores(r) && comprovanteCambioValores(r, { name: p.destino?.cliente || c.kyc_nome || contatos.rotulo(c) }); } catch (err) { console.error('⚠️ Comprovante BRL->BOB:', err.message); }
  const foi = png && (await require('../../zap/comprovante').doPedido(p, png, 'cambioBob').catch(() => false));
  if (!foi) await pedidos.dizer(p, (x, l, res) => require('../../zap/api').texto(x, l.concluido(res))); // sem comprovante pelo menos avisa
  return png;
}

async function fechar(ctx, p, fotos) {
  if (!(await pedidos.concluir(p, ctx.name))) return null;
  if (p.destino && p.destino.direto) return null; // transferencia direta: sem cambio, sem lucro e sem cliente
  const c = await pedidos.contatoDe(p);
  const r = await cambios.create({
    client: (p.destino?.cliente || contatos.rotulo(c)).slice(0, 120), currency_received: 'BRL', amount_received: Number(p.brl),
    amount_delivered: Number(p.bob), note: `WhatsApp #${p.id} (${ctx.name})`,
  }).catch((err) => console.error('⚠️ Câmbio do WhatsApp:', err.message));
  if (!r) return broadcast(`⚠️ <b>Câmbio do pedido #${p.id} NÃO registrado</b>: registre pela tela de câmbios.`);
  await cartao(p, { cambio: r }).catch((err) => console.error(`⚠️ Cartão #${p.id}:`, err.message)); // agora com o lucro de verdade
  fotos.push({ png: await comprovanteBob(p, r, c), nome: `cambio-zap-${p.id}.png` });
  return r;
}

// ctx.fotos = comprovante do banco que o robo mandou; sai no album mesmo se algo falhar no meio
async function enviado(ctx, p) {
  const fotos = [...(ctx.fotos || [])];
  try { return await fechar(ctx, p, fotos); } finally {
    const quem = p.destino?.direto ? 'Transferência direta' : await pedidos.contatoDe(p).then((c) => nome(p, c)).catch(() => 'Cliente');
    await album(fotos, `🧾 <b>${esc(quem)}</b> · #${p.id}${ctx.extra ? `\n${esc(ctx.extra)}` : ''}`, await mensagens(p)).catch((err) => console.error(`⚠️ Comprovantes #${p.id}:`, err.message));
  }
}

module.exports = { enviado };
