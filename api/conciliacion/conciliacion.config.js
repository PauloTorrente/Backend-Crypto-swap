// Contas bancárias: cada lançamento vira uma possível perna de câmbio
const BANKS = {
  ECOPF: { currency: 'BOB', date: 'Fecha y hora', amount: 'Monto (Bs)', type: 'Transacción', counterparty: 'Nota / Contraparte' },
  ECOPJ: { currency: 'BOB', date: 'Fecha y hora', amount: 'Monto (Bs)', type: 'Transacción', counterparty: 'Nota / Contraparte' },
  FIDU: { currency: 'BRL', date: 'Data', amount: 'Valor (R$)', type: 'Tipo', counterparty: 'Contraparte' },
  PICPAY: { currency: 'BRL', date: 'Data', amount: 'Valor (BRL)', type: 'Movimento', counterparty: 'Descrição' },
  // Stone (Joao Soluções, R$): tem data e hora de cada Pix
  STONE: { currency: 'BRL', date: 'Data', amount: 'Valor (R$)', type: 'Tipo', counterparty: 'Contraparte' },
  // GOWD (Joao Soluções, R$): exportações Payins/Payouts, com data e hora (UTC−4) de cada Pix
  GOWD: { currency: 'BRL', date: 'Fecha y hora', amount: 'Valor (R$)', type: 'Tipo', counterparty: 'Contraparte' }
};

// ordens P2P: BNB = Binance da empresa (BRL), BNBPF = Binance pessoal (BOB)
const P2P = {
  BYBIT: { name: 'Bybit', date: 'Fecha y hora', order: 'Nº de orden', side: 'Tipo', fiat: 'Fiat', amount: 'Monto fiat', price: 'Precio (fiat/USDT)', usdt: 'Cantidad USDT', counterparty: 'Contraparte', status: 'Estado' },
  BNB: { name: 'Binance', date: 'Fecha y hora', order: 'Nº de orden', side: 'Tipo', fiat: 'Fiat', amount: 'Total BRL', price: 'Precio (BRL/USDT)', usdt: 'Cantidad USDT', counterparty: 'Contraparte', status: 'Estado' },
  BNBPF: { name: 'Binance PF', date: 'Fecha y hora', order: 'Nº de orden', side: 'Tipo', fiat: 'Fiat', amount: 'Monto fiat', price: 'Precio (fiat/USDT)', usdt: 'Cantidad USDT', counterparty: 'Contraparte', status: 'Estado' }
};

const EXCHANGE_NAMES = Object.fromEntries(Object.entries(P2P).map(([sheet, c]) => [sheet, c.name]));

module.exports = { BANKS, P2P, EXCHANGE_NAMES };
