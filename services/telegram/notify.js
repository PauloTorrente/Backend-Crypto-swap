// avisos que chegam de fora: login no sistema e webhook da gowd
const fmt = require('./format');
const receipt = require('../receipt.service');
const vivo = require('./vivo');
const { broadcast } = require('./bot');
const { album } = require('./album');
const { confirmarPeloWebhook } = require('./pix/resultado');
const { lucroDoPix, ordemDoPix } = require('./pix/lucro');

const ESPERANDO = ['PENDING', 'INITIAL']; // ainda nao aconteceu nada, nao vale um aviso
const calmo = (oque) => (err) => { console.error(`⚠️ ${oque}:`, err.message); return null; };

// login certo chega sem apitar; errado apita
const notifyLogin = (data) => broadcast(fmt.loginAttempt({ ...data, timestamp: new Date().toISOString() }), undefined, { quieto: Boolean(data.success) });

// o aviso da gowd pode chegar antes do cambio ser salvo: espera, senao so ia 1 dos 3 comprovantes
async function cambioSalvo(order) {
  for (let i = 0; order && order.bob_amount && !(order.cambio_id && order.gowd_id) && i < 10; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    await order.reload().catch(calmo('Pedido do Pix'));
  }
}

// pix enviado e concluido: comprovantes num album so (pix, ordem usdt e cambio)
const mandados = new Set(); // a gowd repete o aviso
async function comprovantes(p, order, ped) {
  if (p.id && mandados.has(p.id)) return;
  mandados.add(p.id);
  if (mandados.size > 500) mandados.delete(mandados.values().next().value);
  try {
    await cambioSalvo(order);
    const png = receipt.pixSentReceipt(p);
    // cliente no whatsapp recebe so o comprovante do cambio (bob e brl); sem ele, o do pix
    const cs = await require('./comprovante/auto').pngsDoPix(p).catch(calmo('Comprovantes do câmbio'));
    const cli = require('../zap/comprovante');
    await (cs ? cli.aoCliente(p, cs.cambio, 'cambio') : cli.aoCliente(p, png)).catch((err) => {
      console.error('⚠️ Comprovante ao cliente no WhatsApp:', err.message);
      const zap = require('../zap/api'); // a imagem nao foi: avisa por texto, e se nem isso for a equipe fica sabendo
      return ped && require('../zap/pedidos').dizer(ped, (c, l, r) => zap.texto(c, l.concluido(r)));
    });
    const tag = p.endToEndId || p.id || 'pix';
    const fotos = [{ png, nome: `comprovante-${tag}.png` }, cs && { png: cs.cambio, nome: `cambio-${tag}.png` }, cs && { png: cs.usdt, nome: `ordem-${tag}.png` }];
    const quem = (order && order.client_name) || (p.receiver || {}).name || 'Pix enviado';
    const legenda = `🧾 <b>${fmt.escapeHtml(quem)}</b>${ped ? ` · #${ped.id}` : ''}${p.endToEndId ? `\n🔑 <code>${fmt.escapeHtml(p.endToEndId)}</code>` : ''}`;
    const msgs = { ...(order && order.message_id && { [order.chat_id]: order.message_id }), ...(await vivo.mensagens(ped ? `pedido:${ped.id}` : `gowd:${p.id}`)) };
    await album(fotos, legenda, msgs);
  } catch (err) {
    mandados.delete(p.id);
    console.error('⚠️ Erro ao gerar comprovante:', err.message);
  }
}

async function saida(p) {
  const order = await ordemDoPix(p).catch(calmo('Pedido do Pix'));
  const ped = order && (await require('../zap/contatos').Pedido.findOne({ where: { pix_order_id: order.id } }).catch(calmo('Pedido do WhatsApp')));
  const chave = `gowd:${p.id}`;
  // pix do bot andando normal ja aparece no cartao dele; aqui so o que terminou ou deu problema
  const andando = ESPERANDO.includes(p.status) || p.status === 'SCHEDULED';
  const mostrou = p.id && Object.keys(await vivo.mensagens(chave)).length > 0;
  const jaTemCartao = ped && p.status === 'PAID' && !mostrou;
  if (!(order && andando) && !jaTemCartao) {
    const lucro = p.status === 'PAID' ? await lucroDoPix(p).catch(calmo('Lucro do Pix')) : null;
    const texto = fmt.gowdEvent(p, { order, lucro });
    // quem fez o /pix ja tem o cartao dele com o lucro
    if (p.id) await vivo.mostrar(chave, texto, undefined, { exceto: p.status === 'PAID' && order ? order.chat_id : undefined });
    else await broadcast(texto);
  }
  if (p.status === 'PAID') await comprovantes(p, order, ped);
}

async function entrada(p) {
  // pix de um pedido do whatsapp so atualiza o cartao do pedido
  const achou = await require('../zap/payin').doPix(p).catch(calmo('Pix recebido x pedido'));
  if (achou || ESPERANDO.includes(p.status)) return null;
  return p.id ? vivo.mostrar(`gowd:${p.id}`, fmt.gowdEvent(p)) : broadcast(fmt.gowdEvent(p));
}

async function notifyGowdEvent(p) {
  await confirmarPeloWebhook(p, broadcast).catch(calmo('Confirmar Pix pelo webhook'));
  const dir = fmt.gowdDirection(p);
  // guarda o pix pago pra conciliacao automatica do /relatorio
  require('../relatorio/coleta').doWebhook(p, dir).catch(calmo('Guardar Pix da GOWD'));
  if (dir) return dir === 'out' ? saida(p) : entrada(p);
  console.log('ℹ️ GOWD evento não-Pix:', JSON.stringify(p).slice(0, 1000)); // payload inteiro fica no log
  return broadcast(fmt.gowdOther(p));
}

module.exports = { notifyLogin, notifyGowdEvent };
