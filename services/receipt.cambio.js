// comprovante de ordem USDT a partir do cambio real, pela cotacao de mercado (estilo dos modelos)
const { usdtOrderReceipt } = require('./receipt.usdt');
const { comprobante } = require('./receipt.comprobante');
const { doc } = require('./receipt.layout');
const { ES, PT } = require('./receipt.cambio.textos');

// mostra o valor na moeda certa
function moedaTxt(m, v) {
  const n = Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (m === 'BOB') return `Bs ${n}`;
  if (m === 'BRL') return `R$ ${n}`;
  return `${n} ${m || ''}`.trim();
}

// tira codigo da agenda e emoji do nome; sem nome de verdade vira cliente particular
function nomeLimpo(nome, padrao) {
  const n = String(nome || '').replace(/^#?\d+([.,]\d+)?\s*[-·.:]?\s+/, '').replace(/[^\p{Script=Latin}\p{M}\p{N} .,'&()-]/gu, '').replace(/\s+/g, ' ').trim();
  return !n || /^(avulso|sem nome)\b/i.test(n) ? padrao : n;
}

const data = (d, t) => `${new Date(d).toLocaleString(t.local, { timeZone: t.fuso, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })} (${t.hora})`;

// segunda versao: o documento do cliente, com o BOB recebido e o BRL enviado (ou o contrario)
function fromCambioValores(c, client = {}) {
  const recebido = Number(c.amount_received) || 0;
  const enviado = Number(c.amount_delivered) || 0;
  const bob = c.currency_received === 'BOB';
  const t = bob ? ES : PT; // pagou em bolivianos: documento em espanhol
  // igual ao chat: bolivianos por real, 2 casas arredondado pro lado do cliente
  const porReal = recebido && enviado ? (bob ? recebido / enviado : enviado / recebido) : 0;
  const taxa = porReal ? (bob ? Math.ceil : Math.floor)(porReal * 100 - (bob ? 1e-9 : -1e-9)) / 100 : 0;
  const para = client.para || {}; // quem recebeu o pix, vem da gowd
  const banco = para.bank || {};
  const quando = c.created_at || c.createdAt || new Date();
  return {
    t,
    titulo: t.titulo,
    numero: String(c.id || 0).padStart(6, '0'),
    data: data(quando, t),
    emissor: t.emissor,
    valores: [
      [t.recebido, moedaTxt(c.currency_received, recebido)],
      ...(taxa ? [[t.taxa, `${moedaTxt('BRL', 1)} = ${moedaTxt('BOB', taxa)}`]] : []),
    ],
    total: [t.enviado, moedaTxt(c.currency_delivered, enviado)],
    secoes: [
      { titulo: t.cliente, rows: [[t.nome, nomeLimpo(client.name || c.client, t.particular)], [t.codigo, client.codigo]] },
      { titulo: t.detalhe, quadro: true, rows: [] },
      { titulo: t.destino, rows: [
        [t.forma, c.currency_delivered === 'BRL' ? t.pix : t.conta],
        [t.beneficiario, para.name],
        [t.documento, doc(para.document)],
        [t.banco, banco.name],
        [t.chave, banco.pix && banco.pix.key],
        [t.e2e, client.e2e],
      ] },
    ],
    rodape: t.rodape,
    nfse: client.nfse || null,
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
    date: c.created_at || c.createdAt,
  };
}

// so faz sentido quando o Pix entregou BRL e tem cotacao de mercado
// comprovante de valores (bob e brl) vale nos dois sentidos, so precisa dos precos
const serveValores = (c) => Boolean(c && Number(c.amount_received) > 0 && Number(c.amount_delivered) > 0 && Number(c.usdt_price_delivered) > 0);
const serve = (c) => Boolean(c && c.currency_delivered === 'BRL' && Number(c.usdt_price_delivered) > 0 && Number(c.amount_delivered) > 0);
const comprovanteCambio = (c, client) => usdtOrderReceipt(fromCambio(c, client));
const comprovanteCambioValores = (c, client) => comprobante(fromCambioValores(c, client));

module.exports = { fromCambio, fromCambioValores, comprovanteCambio, comprovanteCambioValores, serve, serveValores };
