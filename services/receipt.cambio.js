// comprovante de ordem USDT a partir do cambio real, pela cotacao de mercado (estilo dos modelos)
const { usdtOrderReceipt } = require('./receipt.usdt');
const { esc } = require('./receipt.layout');

// mostra o valor na moeda certa
function moedaTxt(m, v) {
  const n = Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (m === 'BOB') return `Bs ${n}`;
  if (m === 'BRL') return `R$ ${n}`;
  return `${n} ${m || ''}`.trim();
}

// nome da moeda pro subtitulo do destaque
function moedaNome(m) {
  if (m === 'BOB') return 'Boliviano · BOB';
  if (m === 'BRL') return 'Real · BRL';
  return m || '';
}

// segunda versao: mostra na cara o BOB recebido e o BRL enviado
function fromCambioValores(c, client = {}) {
  const recebido = Number(c.amount_received) || 0; // BOB que o cliente mandou
  const enviado = Number(c.amount_delivered) || 0; // BRL que saiu no Pix
  const preco = Number(c.usdt_price_delivered) || 0; // cotacao de mercado (por USDT)
  // igual ao chat: bolivianos por real, 2 casas arredondado pro lado do cliente
  const bob = c.currency_received === 'BOB';
  const porReal = recebido && enviado ? (bob ? recebido / enviado : enviado / recebido) : 0;
  const taxa = porReal ? (bob ? Math.ceil : Math.floor)(porReal * 100 - (bob ? 1e-9 : -1e-9)) / 100 : 0;
  const pix = c.currency_delivered === 'BRL'; // brl sai por pix, bob sai na conta/qr do cliente
  return {
    subtitle: 'COMPROVANTE DE CÂMBIO',
    pill: 'CÂMBIO · CONCLUÍDO',
    footer: [
      'Comprovante de câmbio emitido pela DonJuan com os valores da operação.',
      pix ? 'A liquidação em reais pode ser conferida pelo ID E2E no Banco Central.' : 'Os bolivianos foram pagos no QR ou na conta informada pelo cliente.',
    ],
    total: enviado,
    date: c.createdAt,
    client: { name: client.name || c.client },
    e2e: client.e2e || null,
    nfse: client.nfse || null,
    taxa: taxa ? `${moedaTxt('BRL', 1)} = ${moedaTxt('BOB', taxa)}` : null,
    cotacaoRef: null, // cliente nao precisa ver a cotacao de referencia
    hero: {
      leftLabel: 'RECEBIDO DO CLIENTE',
      leftValue: esc(moedaTxt(c.currency_received, recebido)),
      leftSize: 48,
      leftSub: moedaNome(c.currency_received),
      rightLabel: pix ? 'ENVIADO VIA PIX' : 'ENVIADO AO CLIENTE',
      rightValue: esc(moedaTxt(c.currency_delivered, enviado)),
      rightSize: 48,
      rightSub: moedaNome(c.currency_delivered),
    },
  };
}

// c = registro Cambio; client = { name }
function fromCambio(c, client = {}) {
  const preco = Number(c.usdt_price_delivered) || 0; // mercado: moeda entregue por USDT
  const entregue = Number(c.amount_delivered) || 0; // o que saiu no Pix (BRL)
  const usdt = preco ? Math.round((entregue / preco) * 100) / 100 : 0; // USDT no mercado, 2 casas
  return {
    side: 'venda',
    asset: 'USDT',
    quantity: usdt,
    unitPrice: preco,
    total: entregue,
    recebidoTxt: moedaTxt(c.currency_received, c.amount_received),
    operacao: `Câmbio ${c.currency_received} → ${c.currency_delivered}`,
    pill: 'CÂMBIO · CONCLUÍDO',
    totalLabel: 'ENVIADO',
    client: { name: client.name || c.client },
    e2e: client.e2e || null,
    nfse: client.nfse || null,
    date: c.createdAt,
  };
}

// so faz sentido quando o Pix entregou BRL e tem cotacao de mercado
// comprovante de valores (bob e brl) vale nos dois sentidos, so precisa dos precos
const serveValores = (c) => Boolean(c && Number(c.amount_received) > 0 && Number(c.amount_delivered) > 0 && Number(c.usdt_price_delivered) > 0);
const serve = (c) => Boolean(c && c.currency_delivered === 'BRL' && Number(c.usdt_price_delivered) > 0 && Number(c.amount_delivered) > 0);
const comprovanteCambio = (c, client) => usdtOrderReceipt(fromCambio(c, client));
const comprovanteCambioValores = (c, client) => usdtOrderReceipt(fromCambioValores(c, client));

module.exports = { fromCambio, fromCambioValores, comprovanteCambio, comprovanteCambioValores, serve, serveValores };
