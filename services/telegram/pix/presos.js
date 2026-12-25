// pix que ficou "enviando" porque o servidor reiniciou no meio: ninguem ia salvar o resultado
const { Op } = require('sequelize');
const fmt = require('../format');
const { PixOrder, ensureSchema } = require('./orders');
const { fechando } = require('../../andamento');

const ESPERA_MS = 60000; // tempo pro envio normal salvar sozinho
const PRESO_MS = 5 * 60000;
const MOTIVO = 'servidor reiniciou durante o envio';

// so marca quem ainda ta sem resposta; com o erro marcado o webhook da gowd consegue fechar
async function soltar(id) {
  const [n] = await PixOrder.update({ error: MOTIVO }, { where: { id, status: 'SENDING', error: null } });
  return n === 1;
}

// a gowd confirmou mas o pedido segue "enviando": espera um pouco e fecha
async function fecharDepois(id, fechar, ms = ESPERA_MS) {
  const o = await PixOrder.findByPk(id);
  if (!o || o.status !== 'SENDING' || o.error) return false;
  await new Promise((r) => setTimeout(r, ms));
  return (await soltar(id)) ? fechar() : false;
}

// nem o webhook chegou: avisa a equipe uma vez
async function conferir(broadcast) {
  await ensureSchema();
  const lista = await PixOrder.findAll({ where: { status: 'SENDING', error: null, updatedAt: { [Op.lt]: new Date(Date.now() - PRESO_MS) } } });
  for (const o of lista) {
    if (!(await soltar(o.id))) continue;
    await broadcast(`🚨 <b>Pix sem resposta: PODE ter saído</b>\n${fmt.escapeHtml(fmt.money(o.amount))} para <code>${fmt.escapeHtml(o.pix_key)}</code>\n` +
      'O servidor reiniciou durante o envio. Confira o extrato da GOWD antes de mandar de novo.');
  }
}

function agendar(broadcast) {
  setTimeout(async () => {
    if (fechando()) return;
    await conferir(broadcast).catch((err) => console.error('⚠️ Pix presos:', err.message));
    agendar(broadcast);
  }, 60000);
}

module.exports = { fecharDepois, conferir, agendar };
