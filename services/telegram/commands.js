// comandos simples: /saldo, /lucro, /cambio, /status, /stop
const fmt = require('./format');
const pix = require('./pix');
const gowd = require('../gowd.service');
const exchange = require('../../api/exchange/exchange.service');
const cambios = require('../../api/cambios/cambios.service');
const { Subscriber } = require('./bot');
const daily = require('./daily');
const taxa = require('./taxa/estado');

const SEM_COTACAO = '❌ Não consegui buscar as cotações agora. Tente de novo em instantes.';

async function saldo({ reply }) {
  if (!gowd.configured()) return reply('⚠️ Consulta de saldo não configurada no servidor (credenciais GOWD).');
  try {
    return reply(fmt.balance(await gowd.getBalances()));
  } catch (err) {
    console.error('⚠️ GOWD saldo:', err.message);
    return reply('❌ Não consegui consultar o saldo agora. Tente de novo em instantes.');
  }
}

// /lucro 1000 BOB 470 = cliente manda 1000 bob e eu entrego 470 reais
async function lucro({ text, reply }) {
  const m = text.slice(6).match(/([\d.,]+)\s*(bob|brl|bs|r\$)\s+(?:r\$|bs)?\s*([\d.,]+)/i);
  const received = m && pix.parseAmount(m[1]);
  const delivered = m && pix.parseAmount(m[3]);
  if (!m || !(received > 0) || !(delivered > 0)) {
    return reply(
      '📈 <b>Simular lucro</b>\n\n<code>/lucro RECEBIDO MOEDA ENTREGUE</code>\n\n' +
        'Cliente manda 1000 bolivianos e eu entrego 470 reais:\n<code>/lucro 1000 BOB 470</code>\n\n' +
        'Cliente manda 500 reais e eu entrego 1020 bolivianos:\n<code>/lucro 500 BRL 1020</code>'
    );
  }
  const currency = /^(bob|bs)$/i.test(m[2]) ? 'BOB' : 'BRL';
  const other = currency === 'BOB' ? 'BRL' : 'BOB';
  try {
    const prices = await exchange.getUsdtPrices();
    const r = cambios.withProfit({
      currency_received: currency,
      amount_received: received,
      currency_delivered: other,
      amount_delivered: delivered,
      usdt_price_received: prices[currency].mid,
      usdt_price_delivered: prices[other].mid,
    });
    return reply(fmt.lucro(r));
  } catch (err) {
    console.error('⚠️ /lucro:', err.message);
    return reply(SEM_COTACAO);
  }
}

// /cambio [margem] [valor], numero menor que 1 e a margem
async function cambio({ text, reply }) {
  try {
    let margin = null;
    let amount = NaN;
    for (const arg of text.split(/\s+/).slice(1)) {
      const asNumber = Number(arg.replace(',', '.'));
      if (asNumber > 0 && asNumber < 1) margin = asNumber;
      else amount = pix.parseAmount(arg);
    }
    const [base, usdt] = await Promise.all([exchange.getPairRates(), exchange.getUsdtPrices()]);
    const uso = margin === null ? await taxa.emUso() : null;
    const pairs = margin === null
      ? { ...base, ...(uso && { BOB_BRL: uso.BOB_BRL, BRL_BOB: uso.BRL_BOB, manual: true }) }
      : { ...base, margin, BOB_BRL: base.bob_per_brl + margin, BRL_BOB: base.bob_per_brl - margin };
    return reply(fmt.cambio(pairs, usdt, amount, base.margin));
  } catch (err) {
    console.error('⚠️ /cambio:', err.message);
    return reply(SEM_COTACAO);
  }
}

async function status({ chatId, sub, reply }) {
  const total = await Subscriber.count({ where: { aprovado: true } });
  const since = sub.createdAt.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  return reply(`✅ Cadastrado desde ${fmt.escapeHtml(since)}.\n👥 Aprovados: ${total}\n🆔 Chat: <code>${fmt.escapeHtml(chatId)}</code>`);
}

async function stop({ sub, reply }) {
  await sub.destroy();
  return reply('🔕 Você não vai mais receber notificações. /start SENHA para voltar.');
}

// /hoje mostra o lucro do dia ate agora
async function hoje({ reply }) {
  try {
    return reply(fmt.dailyReport(await daily.dayTotals()));
  } catch (err) {
    console.error('/hoje:', err.message);
    return reply('❌ Não consegui somar os câmbios de hoje.');
  }
}

module.exports = { '/hoje': hoje, '/saldo': saldo, '/lucro': lucro, '/cambio': cambio, '/status': status, '/stop': stop };
