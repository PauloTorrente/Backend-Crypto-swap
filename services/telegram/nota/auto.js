// nota automatica: pix enviado acima de NFSE_AUTO_MIN (padrao 2 mil) sai sozinho, se tiver tudo certo
const fmt = require('../format');
const nfse = require('../../nfse/dps');
const { ensureTable, activeFor, valorFor } = require('./store');
const { emitNota } = require('./emit');
const { when, validDoc } = require('./flow');

const MIN = () => Number(process.env.NFSE_AUTO_MIN ?? 2000);
const primeiro = (n) => String(n || '').trim().split(/\s+/)[0].toLowerCase();

// devolve o motivo de nao emitir sozinho, ou null se pode
async function porqueNao(order, valor) {
  if (!(MIN() > 0) || Number(order.amount) < MIN()) return 'abaixo do mínimo';
  if (order.client_kind === 'DIRETO') return 'transferência direta';
  if (!['CPF', 'CNPJ'].includes(order.key_type) || !validDoc(nfse.digits(order.pix_key))) return 'chave Pix não é CPF/CNPJ';
  // cliente pagando terceiro: a chave nao e dele
  if (order.client_name && order.receiver_name && primeiro(order.client_name) !== primeiro(order.receiver_name)) return 'Pix para terceiro';
  if (!(valor > 0)) return 'sem lucro registrado';
  if (await activeFor(order.id)) return 'já tem nota';
  return null;
}

// true se emitiu (ou comecou a emitir); false = oferece o botao normal
async function autoNota({ order, chatId, name, api }) {
  if (!nfse.configured()) return false;
  await ensureTable();
  const { valor, cambio } = await valorFor(order);
  const motivo = await porqueNao(order, valor);
  if (motivo) {
    if (Number(order.amount) >= MIN() && MIN() > 0) console.log(`🧾 Nota automática pulada no Pix ${order.id}: ${motivo}`);
    return false;
  }
  const d = {
    orderId: order.id, cambioId: cambio && cambio.id, valor, at: order.createdAt,
    doc: nfse.digits(order.pix_key), nome: order.client_name || order.receiver_name,
    amount: Number(order.amount), bob: order.bob_amount ? Number(order.bob_amount) : null,
  };
  d.texto = nfse.descricao({ nome: d.nome, valorTxt: fmt.money(valor), bobTxt: d.bob ? `Bs ${d.bob}` : '', dataTxt: when(d.at), pixTxt: fmt.money(d.amount) });
  const sendTo = (c, text) => api('sendMessage', { chat_id: c, text, parse_mode: 'HTML', disable_web_page_preview: true });
  const ctx = { chatId, name: `${name} (auto)`, api, sendTo };
  await sendTo(chatId, `🧾 <b>Nota automática</b> (Pix acima de ${fmt.escapeHtml(fmt.money(MIN()))}): ${fmt.escapeHtml(fmt.money(valor))} para ${fmt.escapeHtml(d.nome)}`);
  // nao segura o pix esperando a prefeitura
  emitNota(ctx, d).catch((err) => sendTo(chatId, `❌ Nota automática falhou: ${fmt.escapeHtml(err.message)}`).catch(() => {}));
  return true;
}

module.exports = { autoNota };
