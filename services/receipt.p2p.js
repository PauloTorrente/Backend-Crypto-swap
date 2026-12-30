// transforma uma ordem P2P da conciliacao no comprovante de USDT
const { usdtOrderReceipt } = require('./receipt.usdt');

// nome da exchange a partir da aba da planilha
const EXCHANGE = { BNB: 'Binance', BNBPF: 'Binance', BYBIT: 'Bybit' };

// o. vem do parser da conciliacao; client = { name, doc, institution, pixKey }
function fromP2POrder(o, client = {}) {
  return {
    exchange: EXCHANGE[o.sheet] || o.sheet || 'P2P',
    orderId: o.order,
    side: /vent?a/i.test(o.side || '') ? 'venda' : 'compra',
    asset: 'USDT',
    quantity: o.usdt,
    unitPrice: o.price,
    total: o.amount,
    nickname: o.counterparty || null,
    client,
    date: new Date(new Date(o.date).getTime() + 4 * 3600000), // a planilha guarda a hora da bolivia como se fosse utc
  };
}

// Retorna o PNG (Buffer) do comprovante de uma ordem P2P
const comprovanteP2P = (o, client) => usdtOrderReceipt(fromP2POrder(o, client));

module.exports = { fromP2POrder, comprovanteP2P };
