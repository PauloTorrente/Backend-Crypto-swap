// avisos do whatsapp que chegam no telegram
const { broadcast, broadcastPhoto } = require('../bot');
const { esc } = require('../flow/session');
const contatos = require('../../zap/contatos');
const pedidos = require('../../zap/pedidos');
const t = require('../../zap/textos');

const TITULO = {
  REVISAO: '🔎 <b>Pedido para conferir</b>',
  PAGAR: '⏳ <b>Esperando o cliente pagar</b>',
  RECEBIDO: '💰 <b>Dinheiro recebido, falta enviar</b>',
  PAGANDO: '🤖 <b>Robô pagando os bolivianos</b>',
  CONCLUIDO: '✅ <b>Pedido concluído</b>',
  CANCELADO: '🚫 <b>Pedido cancelado</b>',
  EXPIRADO: '⌛ <b>Pedido venceu sem pagamento</b>',
  DIVERGENTE: '🚨 <b>Pagou valor diferente: resolver na mão</b>',
};

const b = (text, acao, id) => ({ text, callback_data: `zp:${acao}:${id}` });
const quem = (c) => `👤 <b>${esc(contatos.rotulo(c))}</b>${c.telefone ? ` · <a href="https://wa.me/${c.telefone}">+${c.telefone}</a>` : ''}`;
const botaoLigar = (c, texto = '🔗 Ligar ao KYC') => ({ inline_keyboard: [[b(texto, 'lig', c.id)]] });

function teclado(p, c) {
  const x = [];
  if (p.status === 'REVISAO') x.push([c.kyc_id ? b('✅ Aprovar e cobrar', 'ok', p.id) : b('🔗 Ligar ao KYC', 'lig', c.id)]);
  // kyc demorando: aprova com o nome do contato e liga ao kyc depois
  if (p.status === 'REVISAO' && (!c.kyc_id || /não respondeu/.test(p.motivo || ''))) x.push([b('⚡ Aprovar com o nome do contato', 'okn', p.id)]);
  if (p.status === 'PAGAR' && p.recebe === 'BRL') x.push([b('✅ O Pix caiu na conta', 'rec', p.id)]);
  if (p.status === 'RECEBIDO' && !(p.recebe === 'BOB' && p.pix_order_id)) x.push([p.recebe === 'BOB' ? b('💸 Enviar Pix', 'pix', p.id) : b('✅ Já enviei os bolivianos', 'env', p.id)]); // pix ja saindo: sem botao
  const robo = require('../../zap/robo'); // acima do teto ou depois de falhar, o robo so paga com esse botao
  if (p.status === 'RECEBIDO' && p.recebe === 'BRL' && p.destino && p.destino.foto && !robo.serve(p)) x.push([b('🤖 Robô pagar', 'rob', p.id)]);
  if (p.status === 'PAGANDO') x.push([b('✅ Já enviei os bolivianos', 'env', p.id)]);
  if (['REVISAO', 'PAGAR'].includes(p.status)) x.push([b('🚫 Cancelar pedido', 'no', p.id)]);
  return x.length ? { inline_keyboard: x } : undefined;
}

function destino(d) {
  if (!d) return '';
  if (d.chave) return `\n🔑 ${esc(d.tipo)}: <code>${esc(d.chave)}</code>`;
  return d.foto ? '\n🏦 QR do cliente na foto' : `\n🏦 ${esc(d.texto)}`;
}

// um cartao a cada passo do pedido
async function cartao(p) {
  const c = await pedidos.contatoDe(p);
  const r = t.resumo(p);
  // na hora de pagar manda o QR do cliente junto
  if (p.destino && p.destino.foto && ['REVISAO', 'RECEBIDO'].includes(p.status)) {
    await broadcastPhoto(Buffer.from(p.destino.foto, 'base64'), `🏦 QR do cliente · WhatsApp #${p.id} · pagar <b>${r.recebe}</b>`, 'qr-cliente.png');
  }
  if (p.destino && p.destino.direto) {
    const titulo = p.status === 'RECEBIDO' ? '⏳ <b>Falta pagar</b>' : TITULO[p.status];
    return broadcast(`${titulo} · #${p.id}\n${require('../pagarbob.direto').resumo(p)}${p.motivo ? `\n⚠️ ${esc(p.motivo)}` : ''}`, teclado(p, c));
  }
  const lucro = await require('./lucro').linha(p); // tarde pra nao dar require circular
  return broadcast(
    `${TITULO[p.status]} · WhatsApp #${p.id}\n${p.destino?.cliente ? `👤 <b>${esc(p.destino.cliente)}</b>` : quem(c)}\n\n📥 Cliente envia: <b>${r.envia}</b>\n📤 Cliente recebe: <b>${r.recebe}</b>\n💱 Câmbio: ${r.taxa}${lucro}` +
      `${destino(p.destino)}${p.motivo ? `\n⚠️ ${esc(p.motivo)}` : ''}${p.por ? `\n<i>Por: ${esc(p.por)}</i>` : ''}`,
    teclado(p, c)
  );
}

const curto = (x) => esc(String(x).slice(0, 200));
const chamou = (c, motivo) =>
  broadcast(`🙋 <b>Cliente quer atendimento no WhatsApp</b>\n${quem(c)}${motivo ? `\n${curto(motivo)}` : ''}\n<i>O bot fica quieto com ele por 2 horas.</i>`);
const erro = (c, msg) => broadcast(`⚠️ <b>O bot do WhatsApp deu erro com um cliente</b>\n${quem(c)}\n<i>${curto(msg)}</i>`);
const falhou = (p, c, msg) => broadcast(`⚠️ <b>Não consegui avisar o cliente</b> do pedido #${p.id}\n${quem(c)}\n<i>${curto(msg)}</i>`);
const duvida = (c, texto) =>
  broadcast(`❓ <b>Contato da agenda não bate com o KYC</b>\n${quem(c)}\nAgenda: ${esc(c.agenda)}\n${curto(texto)}`, botaoLigar(c, '🔗 Escolher o código'));
const numeroNovo = (c) => broadcast(`🆕 <b>Número novo no WhatsApp</b>\n${quem(c)}\nQual é o código dele no KYC?`, botaoLigar(c));

module.exports = { quem, botaoLigar, cartao, chamou, erro, falhou, duvida, numeroNovo };
