// /pagarbob sem cambio: divida, compra, mercado... o robo paga e nao conta lucro, mas fica registrado com o motivo
const { end, btn, cancelRow, ask, esc } = require('./flow/session');
const { codigoCerto } = require('./flow/codigo');
const { parseAmount } = require('./pix/parse');
const { broadcast } = require('./bot');
const estado = require('./taxa/estado');
const faixa = require('../zap/faixa');
const { achar, Pedido, ensure } = require('../zap/contatos');

const n = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MOTIVOS = ['🛒 Compra', '🤝 Dívida', '🏢 Despesa da empresa'];

function start(ctx, s) {
  s.step = 'dvalor';
  return ask(ctx, '🧾 <b>Transferência direta</b> (sem câmbio)\n\nQuantos <b>bolivianos</b> pagar? Ex.: <code>150,50</code>', [cancelRow(s)]);
}

async function texto(ctx, s, text) {
  if (s.step === 'dvalor') {
    const bob = parseAmount(text.replace(/^(bs|bob)\.?\s*/i, '').replace(/\s*(bs|bob)\.?$/i, ''));
    if (!(bob > 0)) return ask(ctx, '❌ Manda só o valor em bolivianos. Ex.: <code>150,50</code>', [cancelRow(s)]);
    const { mid } = await estado.mercado();
    if ((await faixa.usdt({ brl: bob / mid })) >= faixa.PESSOAL()) {
      end(ctx.chatId);
      return ctx.sendTo(ctx.chatId, `🙋 A partir de ${faixa.PESSOAL()} USDT o robô não paga: faça na mão.`);
    }
    s.data.bob = bob;
    s.step = 'dmotivo';
    return ask(ctx, '📝 <b>Pra que é?</b> Escolhe ou escreve (ex.: <i>devendo ao Pedro</i>).', [...MOTIVOS.map((m, i) => [btn(s, m, 'motivo', i)]), cancelRow(s)]);
  }
  if (s.step === 'dmotivo') {
    const m = text.replace(/\s+/g, ' ').trim().slice(0, 100);
    return m.length < 3 ? ask(ctx, 'Escreve um motivo curto, ou toca num botão.', [cancelRow(s)]) : pedirCodigo(ctx, s, m);
  }
  return (await codigoCerto(ctx, s, text)) ? fila(ctx, s) : null; // dtotp
}

const motivo = (ctx, s, i) => (s.step === 'dmotivo' && MOTIVOS[Number(i)] ? pedirCodigo(ctx, s, MOTIVOS[Number(i)]) : null);

// dinheiro saindo sem nada entrar: authenticator em qualquer valor, igual a transferencia direta do /pix
function pedirCodigo(ctx, s, m) {
  s.data.motivo = m;
  s.step = 'dtotp';
  return ask(ctx, `🧾 <b>Transferência direta</b>\n📤 Robô paga: <b>Bs ${n(s.data.bob)}</b>\n📝 ${esc(m)}\n💱 Sem câmbio e sem lucro\n\n🔐 Manda o <b>código do Authenticator</b> para pagar.`, [cancelRow(s)]);
}

async function fila(ctx, s) {
  if (!end(ctx.chatId)) return null; // ja entrou na fila
  const { bob, foto, motivo: m } = s.data;
  const r = await achar({ user_id: 'telegram-direto', perfil: 'Transferência direta (Telegram)' });
  await ensure();
  const p = await Pedido.create({
    contato_id: r.c.id, recebe: 'BRL', bob, brl: 0, taxa: 0, status: 'RECEBIDO', por: ctx.name,
    destino: { foto, robo_ok: true, telegram: true, direto: { motivo: m, por: ctx.name } },
  });
  return broadcast(`🧾 <b>Transferência direta #${p.id} na fila do robô</b>: <b>Bs ${n(bob)}</b>\n📝 ${esc(m)} · por ${esc(ctx.name)}`);
}

// linhas do cartao e do aviso final
const resumo = (p) => `🧾 <b>Transferência direta</b> (sem câmbio)\n📤 Valor: <b>Bs ${n(p.bob)}</b>\n📝 ${esc(p.destino.direto.motivo)}\n👤 Pedido por: ${esc(p.destino.direto.por)}`;

module.exports = { start, texto, motivo, resumo };
