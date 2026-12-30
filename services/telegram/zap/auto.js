// pix automatico do whatsapp: ate 200 usdt com lucro bom, ou cliente com credito, sai sem authenticator (ver zap/faixa)
const bot = require('../bot');
const pix = require('../pix');
const { sendOrder } = require('../pix/send');
const contatos = require('../../zap/contatos');
const faixa = require('../../zap/faixa');

const NOME = 'WhatsApp automático';

async function tentar(p) {
  const valor = Number(p.brl);
  if (!(p.destino && p.destino.chave) || p.recebe !== 'BOB' || p.status !== 'RECEBIDO' || p.pix_order_id) return false;
  if (!(valor > 0) || (await faixa.de(p)) !== 'auto') return false;
  // sem o motivo no cartao ninguem entendia porque nao saiu sozinho
  const barra = valor > pix.maxValue() ? `acima do ${pix.maxLabel()}` : (await pix.sentToday()) + valor > pix.DAILY_LIMIT ? 'passa do limite de Pix do dia' : null;
  if (barra) { await p.update({ motivo: `Pix automático não saiu: ${barra}` }); return false; }
  const lista = (k) => (process.env[k] || '').split(',').map((s) => s.trim()).filter(Boolean);
  // chat do cartao: o fixo, senao o primeiro adm, senao o primeiro aprovado no bot
  const sub = await bot.Subscriber.findOne({ where: { aprovado: true }, order: [['createdAt', 'ASC']] }).catch(() => null);
  const chatId = lista('TELEGRAM_CHAT_IDS')[0] || lista('TELEGRAM_ADMIN_IDS')[0] || (sub && sub.chat_id);
  if (!chatId) return false; // ninguem pra mostrar o cartao, fica no manual
  const c = await contatos.Contato.findByPk(p.contato_id);
  await pix.ensureSchema();
  const order = await pix.PixOrder.create({
    chat_id: String(chatId), requested_by: NOME, pix_key: p.destino.chave, key_type: p.destino.tipo, amount: valor,
    description: `WhatsApp #${p.id}`, client_kind: c.kyc_id ? 'KYC' : 'RAPIDO', client_code: c.kyc_codigo || null,
    client_name: c.kyc_nome || contatos.rotulo(c), kyc_id: c.kyc_id || null, bob_amount: Number(p.bob) || null,
  });
  // trava: se alguem ja abriu o pix na mao, desiste
  const [n] = await contatos.Pedido.update({ pix_order_id: order.id }, { where: { id: p.id, status: 'RECEBIDO', pix_order_id: null } });
  if (!n) { await order.update({ status: 'CANCELED', error: 'aberto na mão antes' }); return false; }
  const { cartao } = require('./cartao'); // tarde pra nao dar require circular
  const mostra = (op) => cartao(p, op).catch((err) => console.error(`⚠️ Cartão #${p.id}:`, err.message));
  mostra(); // sem esperar, o dinheiro sai antes; o cartao do pedido ja mostra tudo
  await sendOrder({ order, chatId, cardId: null, name: NOME, api: bot.api, broadcast: bot.broadcast });
  // nao saiu com certeza (saldo, chave errada, limite): solta o pedido e a equipe recebe o cartao com o botao
  await order.reload();
  if (['FAILED', 'CANCELED'].includes(order.status)) {
    await contatos.Pedido.update({ pix_order_id: null, motivo: `Pix automático não saiu: ${order.error ? pix.friendlyError({ message: order.error }) : 'cancelado'}`.slice(0, 250) }, { where: { id: p.id, pix_order_id: order.id } });
    await p.reload();
    return false;
  }
  if (order.status === 'SENDING') await mostra({ alerta: 'A GOWD não respondeu: o Pix PODE ter saído. Confira o extrato antes de mandar de novo.' });
  if (order.status === 'SENT' && order.bob_amount && !order.cambio_id) await bot.broadcast(`⚠️ <b>Câmbio do pedido #${p.id} NÃO registrado</b>: o Pix saiu, registre pela tela de câmbios.`);
  return true;
}

module.exports = { tentar };
