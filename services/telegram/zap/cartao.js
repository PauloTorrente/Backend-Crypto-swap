// o cartao do pedido: quem e o cliente, quanto troca e em que pe esta. Um so por pedido, sempre atualizado
const { broadcastPhoto } = require('../bot');
const { esc } = require('../flow/session');
const vivo = require('../vivo');
const contatos = require('../../zap/contatos');
const pedidos = require('../../zap/pedidos');
const premium = require('../../zap/premium');
const resolver = require('../../zap/resolver');
const t = require('../../zap/textos');

const chaveDe = (p) => `pedido:${p.id}`;
const b = (text, acao, id) => ({ text, callback_data: `zp:${acao}:${id}` });
const roboPaga = (p) => require('../../zap/robo').serve(p);
const pixSaindo = (p) => p.recebe === 'BOB' && Boolean(p.pix_order_id);

// titulo curto do momento do pedido
function fase(p) {
  if (p.status === 'CANCELADO' && p.motivo === resolver.NA_MAO) return ['✅', 'resolvido na mão'];
  if (p.status === 'RECEBIDO') {
    if (pixSaindo(p)) return ['🚀', 'pagou, enviando o Pix'];
    return roboPaga(p) ? ['🤖', 'na fila do robô'] : ['💰', 'PAGOU, FALTA ENVIAR'];
  }
  return {
    REVISAO: ['🔎', 'CONFERIR PEDIDO'], PAGAR: ['⏳', 'esperando pagar'], PAGANDO: ['🤖', 'robô pagando'], CONCLUIDO: ['✅', 'concluído'],
    CANCELADO: ['🚫', 'cancelado'], EXPIRADO: ['⌛', 'venceu sem pagar'], DIVERGENTE: ['🚨', 'PAGOU VALOR DIFERENTE'],
  }[p.status] || ['•', p.status];
}

// parado esperando alguem da equipe
const precisa = (p) => ['REVISAO', 'DIVERGENTE'].includes(p.status) || (p.status === 'RECEBIDO' && !pixSaindo(p) && !roboPaga(p));

function teclado(p, c) {
  const x = [];
  const semKyc = !c.kyc_id && !(p.destino && p.destino.telegram);
  if (p.status === 'REVISAO' && c.kyc_id) x.push([b('✅ Aprovar e cobrar', 'ok', p.id)]);
  // kyc demorando: aprova com o nome do contato e liga ao kyc depois
  if (p.status === 'REVISAO' && (!c.kyc_id || /não respondeu/.test(p.motivo || ''))) x.push([b('⚡ Aprovar com o nome do contato', 'okn', p.id)]);
  if (semKyc && ['REVISAO', 'PAGAR'].includes(p.status)) x.push([b('🔗 Ligar ao KYC', 'lig', c.id)]);
  if (p.status === 'PAGAR' && p.recebe === 'BRL') x.push([b('✅ O Pix caiu na conta', 'rec', p.id)]);
  if (p.status === 'RECEBIDO' && !pixSaindo(p)) x.push([p.recebe === 'BOB' ? b('💸 Enviar Pix', 'pix', p.id) : b('✅ Já enviei os bolivianos', 'env', p.id)]);
  // acima do teto ou depois de falhar, o robo so paga com esse botao
  if (p.status === 'RECEBIDO' && p.recebe === 'BRL' && p.destino && p.destino.foto && !roboPaga(p)) x.push([b('🤖 Robô pagar', 'rob', p.id)]);
  if (p.status === 'PAGANDO') x.push([b('✅ Já enviei os bolivianos', 'env', p.id)]);
  if (resolver.pode(p)) x.push([b('☑️ Resolvi na mão', 'res', p.id)]); // pagou valor diferente, devolveu ou mandou por fora
  if (['REVISAO', 'PAGAR'].includes(p.status)) x.push([b('🚫 Cancelar pedido', 'no', p.id)]);
  return x.length ? { inline_keyboard: x } : undefined;
}

// kyc primeiro, depois o nome do /premium, por ultimo o da agenda; estrela = premium
async function nome(p, c) {
  const vip = await premium.ler(c.telefone).catch(() => null);
  const n = (p.destino && p.destino.cliente) || (c.kyc_id ? contatos.rotulo(c) : (vip && vip.nome) || contatos.rotulo(c));
  return `${vip ? '⭐ ' : ''}${n}`;
}

// a chave aparece quando alguem vai pagar ou conferir, e no resumo final
function destino(d) {
  if (d.chave) return `🔑 ${esc(d.tipo)}: <code>${esc(d.chave)}</code>`;
  return d.foto ? '' : `🏦 ${esc(d.texto)}`;
}

async function pagador(p) {
  if (p.destino && p.destino.pagador) return p.destino.pagador;
  if (!p.cobro_id) return null;
  const x = await require('../cobro/store').Cobro.findByPk(p.cobro_id).catch(() => null);
  return x && x.payer_name;
}

const AUTOMATICO = ['Banco Económico', 'Pix conferido pela GOWD', 'WhatsApp automático', 'tempo'];
// so mostra quem pagou quando parece ser outra pessoa
const palavras = (x) => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z]{3,}/g) || [];
const mesmaPessoa = (a, b) => palavras(a).filter((w) => palavras(b).includes(w)).length >= 2;

async function texto(p, c, { alerta, cambio }) {
  const [icone, situacao] = fase(p);
  const d = p.destino || {};
  const motivo = !['CONCLUIDO', 'CANCELADO'].includes(p.status) && p.motivo; // depois de fechado o motivo antigo so confunde
  const fim = [`#${p.id}`];
  const x = [];
  if (d.direto) {
    x.push(`${icone} <b>Transferência direta</b> · ${situacao}`, `<b>${t.dinheiro(p.bob, 'BOB')}</b> · ${esc(d.direto.motivo)}`);
    fim.push(`pedido por ${esc(d.direto.por)}`);
  } else {
    const r = t.resumo(p);
    const quem = await pagador(p);
    const lucro = require('./lucro'); // tarde pra nao dar require circular
    x.push(`${icone} <b>${esc(await nome(p, c))}</b> · ${situacao}`, `<b>${r.envia}</b> ➜ <b>${r.recebe}</b>`);
    x.push(`💱 ${r.taxa}${cambio ? lucro.deCambio(cambio) : await lucro.linha(p)}`);
    if (quem && !mesmaPessoa(quem, await nome(p, c))) x.push(`💵 Pago por: ${esc(quem)}`);
    if ((precisa(p) && p.destino) || (p.status === 'CONCLUIDO' && d.chave)) x.push(destino(d));
    fim.push(d.telegram ? '/pagarbob' : 'WhatsApp');
    if (c.telefone && p.status !== 'CONCLUIDO') fim.push(`<a href="https://wa.me/${c.telefone}">+${c.telefone}</a>`);
  }
  if (motivo) x.push(`⚠️ ${esc(motivo)}`);
  if (alerta) x.push(`🚨 <b>${esc(alerta)}</b>`);
  if (p.por && !AUTOMATICO.includes(p.por)) fim.push(esc(p.por));
  return [...x.filter(Boolean), `<i>${fim.join(' · ')}</i>`].join('\n');
}

// so apita de novo quando alguem precisa agir; op: alerta, cambio (ja registrado), quieto
function cartao(p, op = {}) {
  return vivo.emFila(`montar:${p.id}`, async () => {
    const atual = (await pedidos.Pedido.findByPk(p.id)) || p; // le de novo, pra nunca mostrar um passo velho
    const c = await pedidos.contatoDe(atual);
    const chamar = Boolean(op.alerta) || precisa(atual) || (atual.status === 'PAGAR' && Boolean(atual.motivo));
    // vai ser pago na mao: o QR do cliente vai junto
    if (!op.quieto && atual.status === 'RECEBIDO' && precisa(atual) && atual.destino && atual.destino.foto) {
      await broadcastPhoto(Buffer.from(atual.destino.foto, 'base64'), `🏦 QR para pagar <b>${t.dinheiro(atual.bob, 'BOB')}</b> · #${atual.id}`, 'qr-cliente.png');
    }
    await vivo.mostrar(chaveDe(atual), await texto(atual, c, op), teclado(atual, c), { novo: chamar && !op.quieto });
  });
}

module.exports = { cartao, nome, mensagens: (p) => vivo.mensagens(chaveDe(p)) };
