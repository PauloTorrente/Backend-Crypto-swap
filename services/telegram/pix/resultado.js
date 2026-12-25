// o que fazer depois de mandar o pix: salvar, tratar falha e confirmar pelo webhook
const { Op } = require('sequelize');
const fmt = require('../format');
const { PixOrder, registerCambio, friendlyError } = require('./orders');
const { fecharDepois } = require('./presos');

// erros que a gowd so da quando o dinheiro nao saiu
const NAO_SAIU = /not found|não encontrada|Consulta Chave|lookup limit|limit was reached|insufficient|saldo/i;
const incerto = (err) => Boolean(err.incerto) && !NAO_SAIU.test(String(err.message));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// o pix ja saiu, entao tenta salvar 3 vezes antes de desistir
async function salvar(order, campos, ms = 1000) {
  for (let i = 1; i <= 3; i++) {
    try { await order.update(campos); return true; } catch (err) {
      console.error(`⚠️ Pix ${order.id}: não salvou no banco (${i}/3):`, err.message);
      if (i < 3) await espera(ms * i);
    }
  }
  return false;
}

async function falhou(order, err, edit) {
  console.error('❌ Pix bot falhou:', err.message);
  if (!incerto(err)) {
    await salvar(order, { status: 'FAILED', error: err.message });
    return edit(fmt.pixResult(order, 'FAILED', { errorMessage: friendlyError(err) }));
  }
  // sem resposta nao quer dizer que nao saiu: fica SENDING e o webhook decide
  await salvar(order, { error: `sem resposta: ${err.message}` });
  return edit(fmt.pixResult(order, 'SENDING') +
    '\n🚨 <b>A GOWD não respondeu: o Pix PODE ter saído.</b>\nConfira o extrato antes de mandar de novo. Se a GOWD confirmar, eu aviso aqui.');
}

// a gowd aceitou e recusou depois: reabre o pedido e avisa forte. So com o id do envio que valeu (o de uma tentativa antiga nao conta)
async function recusadoDepois(id, p, broadcast) {
  let order = await PixOrder.findByPk(id);
  if (order && order.status === 'SENDING' && !order.error) { await espera(5000); order = await PixOrder.findByPk(id); } // aviso chegou antes de salvar
  if (!order || !p.id || order.gowd_id !== p.id) return false;
  const [n] = await PixOrder.update({ status: 'FAILED', gowd_status: p.status, error: 'recusado depois de aceito' }, { where: { id, status: 'SENT' } });
  if (!n) return false;
  const { Pedido } = require('../../zap/contatos'); // tarde pra nao dar require circular
  const ped = await Pedido.findOne({ where: { pix_order_id: id } }).catch(() => null);
  await broadcast(`🚨 <b>PIX RECUSADO DEPOIS DE ACEITO</b>\n${fmt.escapeHtml(fmt.money(order.amount))} para <code>${fmt.escapeHtml(order.pix_key)}</code>\nO dinheiro <b>não chegou</b> no cliente. Confira o extrato da GOWD antes de mandar de novo.` +
    (order.cambio_id ? `\n📒 O câmbio <b>#${order.cambio_id}</b> já estava registrado: corrija para não contar 2 vezes.` : ''));
  if (!ped) return true;
  await Pedido.update({ status: 'RECEBIDO', pix_order_id: null, motivo: `Pix recusado depois de aceito (${p.status})` }, { where: { id: ped.id, pix_order_id: id, status: ['RECEBIDO', 'CONCLUIDO'] } });
  await ped.reload();
  await require('../zap').cartao(ped);
  return true;
}

// webhook da gowd resolve o pix que ficou sem resposta
async function confirmarPeloWebhook(p, broadcast) {
  const m = String(p.code || '').match(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/i);
  const ruim = ['ERROR', 'CANCELED', 'EXPIRED'].includes(p.status);
  if (!m || (p.status !== 'PAID' && !ruim)) return false;
  const [n] = await PixOrder.update(
    { status: ruim ? 'FAILED' : 'SENT', gowd_id: p.id || null, gowd_status: p.status },
    { where: { id: m[0], status: 'SENDING', error: { [Op.ne]: null } } }
  );
  if (!n && ruim) return recusadoDepois(m[0], p, broadcast);
  if (!n) { // sem await: os outros avisos do pix nao esperam
    fecharDepois(m[0], () => confirmarPeloWebhook(p, broadcast)).catch((err) => console.error('⚠️ Pix preso:', err.message));
    return false;
  }
  const order = await PixOrder.findByPk(m[0]);
  if (ruim) await broadcast(fmt.pixResult(order, 'FAILED', { status: p.status }));
  else if (order.bob_amount && !order.cambio_id) await registerCambio(order, broadcast, { status: p.status });
  else await broadcast(fmt.pixResult(order, 'SENT', { status: p.status }));
  return true;
}

module.exports = { incerto, salvar, falhou, confirmarPeloWebhook };
