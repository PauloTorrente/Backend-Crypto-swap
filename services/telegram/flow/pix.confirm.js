// monta o pedido com o lucro e manda o cartao de confirmar
const fmt = require('../format');
const pix = require('../pix');
const exchange = require('../../../api/exchange/exchange.service');
const cambios = require('../../../api/cambios/cambios.service');
const { end } = require('./session');

async function pixConfirm(ctx, s) {
  const { client: c, fields: f, bob } = s.data;
  let profit = null;
  if (bob) {
    const prices = await exchange.getUsdtPrices();
    profit = cambios.withProfit({
      currency_received: 'BOB',
      amount_received: bob,
      currency_delivered: 'BRL',
      amount_delivered: f.amount,
      usdt_price_received: prices.BOB.mid,
      usdt_price_delivered: prices.BRL.mid,
    });
  }
  await pix.ensureSchema();
  const order = await pix.PixOrder.create({
    chat_id: String(ctx.chatId),
    requested_by: ctx.name,
    ...f,
    description: f.description || 'Pix via bot',
    client_kind: c.kind,
    client_code: c.codigo || null,
    client_name: c.nome,
    kyc_id: c.id || null,
    bob_amount: bob || null,
  });
  end(ctx.chatId);

  const text = fmt.pixWizardConfirm(order, profit, s.data.check, pix.CONFIRM_MS / 60000);
  return pix.cartaoPix({ order, chatId: ctx.chatId, name: ctx.name, api: ctx.api, text });
}

module.exports = { pixConfirm };
