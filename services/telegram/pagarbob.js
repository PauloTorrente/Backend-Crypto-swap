// /pagarbob: cliente mandou reais, a equipe manda o QR dele e o robo do celular paga os bolivianos
const { begin, end, btn, cancelRow, ask, esc } = require('./flow/session');
const { broadcast } = require('./bot');
const { codigoCerto } = require('./flow/codigo');
const direto = require('./pagarbob.direto');
const estado = require('./taxa/estado');
const semaforo = require('./taxa/semaforo');
const premium = require('../zap/premium');
const faixa = require('../zap/faixa');
const contatos = require('../zap/contatos');
const { Pedido, ensure } = contatos;

const n = (v, d = 2) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const FOTO_MAX = 3 * 1024 * 1024;

function start(ctx) {
  if (process.env.WHATSAPP_BRL_BOB !== '1') return ctx.sendTo(ctx.chatId, '⏸ BRL → BOB está desligado por enquanto: só BOB → BRL. Volta com WHATSAPP_BRL_BOB=1 no Render.');
  require('../zap/robo').vaiPagar(); // o robo ja vai entrando no banco
  const s = begin(ctx.chatId, 'pagarbob', 'foto');
  return ask(ctx, '🤖 <b>Pagar bolivianos pelo robô</b>\n\nManda a <b>foto do QR de cobrança</b> de quem vai receber (em Bs).', [cancelRow(s)]);
}

// foto do qr, depois quem e o cliente
async function foto(ctx, s, msg) {
  if (s.step !== 'foto') return ask(ctx, 'Use os botões, ou /cancelar.');
  const f = await ctx.download(msg);
  if (!f || !/^image\//.test(f.mime) || f.buffer.length > FOTO_MAX) return ask(ctx, '❌ Manda a <b>foto</b> do QR (imagem, até 3 MB).', [cancelRow(s)]);
  s.data.foto = f.buffer.toString('base64');
  s.step = 'cli';
  s.data.vips = await premium.listar();
  return ask(ctx, '👤 <b>De quem é?</b> Se não é câmbio (dívida, compra), use a transferência direta.', [...s.data.vips.map((v, i) => [btn(s, `⭐ ${v.nome}`.slice(0, 40), 'cli', i)]), [btn(s, '💱 Avulso (câmbio do /taxa)', 'cli', 'a')], [btn(s, '🧾 Transferência direta (sem câmbio)', 'cli', 'd')], cancelRow(s)]);
}

// quanto o cliente mandou em reais -> bolivianos pelo cambio dele
async function valor(ctx, s, text) {
  if (['dvalor', 'dmotivo', 'dtotp'].includes(s.step)) return direto.texto(ctx, s, text);
  if (s.step === 'totp') return codigo(ctx, s, text);
  if (s.step !== 'valor') return ask(ctx, 'Use os botões, ou /cancelar.');
  const brl = Number(String(text).replace(/[^\d,.]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  if (!(brl > 0)) return ask(ctx, '❌ Manda só o valor em reais. Ex.: <code>1000</code>', [cancelRow(s)]);
  const { mid } = await estado.mercado();
  const t = s.data.vip ? premium.taxas(mid) : await estado.emUso();
  if (!t) { end(ctx.chatId); return ctx.sendTo(ctx.chatId, '❌ Ninguém definiu o câmbio no /taxa.'); }
  const lucro = mid - t.BRL_BOB;
  if (lucro < semaforo.MIN() - 1e-6) { end(ctx.chatId); return ctx.sendTo(ctx.chatId, `🔴 Sinal vermelho: o lucro desse câmbio (${n(lucro, 3)}) está abaixo de ${semaforo.MIN()}. Veja o /taxa.`); }
  const bob = Math.floor(brl * t.BRL_BOB * 100 + 1e-6) / 100;
  const usdt = await faixa.usdt({ brl });
  Object.assign(s.data, { brl, bob, taxa: t.BRL_BOB });
  const resumo = `📥 Cliente mandou: <b>R$ ${n(brl)}</b>\n📤 Robô paga: <b>Bs ${n(bob)}</b>\n💱 Câmbio: ${n(t.BRL_BOB, 4)}${s.data.vip ? ' ⭐ premium' : ''} · lucro ${n(lucro, 3)}\n≈ ${n(usdt, 0)} USDT`;
  if (usdt >= faixa.PESSOAL()) { end(ctx.chatId); return ctx.sendTo(ctx.chatId, `${resumo}\n\n🙋 A partir de ${faixa.PESSOAL()} USDT é atendimento pessoal: pague na mão.`); }
  if (usdt > faixa.AUTO()) { s.step = 'totp'; return ask(ctx, `${resumo}\n\n🔐 Acima de ${faixa.AUTO()} USDT: manda o <b>código do Authenticator</b> para o robô pagar.`, [cancelRow(s)]); }
  s.step = 'ok';
  return ask(ctx, `${resumo}\n\nConfere com o Pix que caiu?`, [[btn(s, '✅ Sim, robô paga', 'ok')], cancelRow(s)]);
}

async function codigo(ctx, s, text) {
  return (await codigoCerto(ctx, s, text)) ? fila(ctx, s) : null;
}

// cria o pedido ja recebido e liberado: o robo pega na proxima volta (15s)
async function fila(ctx, s) {
  end(ctx.chatId);
  const d = s.data;
  const r = d.vip ? await contatos.achar({ telefone: d.vip.tel }) : await contatos.achar({ user_id: 'telegram-avulso', perfil: 'Avulso (Telegram)' });
  if (r.novo && d.vip) await r.c.update({ perfil: d.vip.nome });
  await ensure();
  const p = await Pedido.create({
    contato_id: r.c.id, recebe: 'BRL', bob: d.bob, brl: d.brl, taxa: d.taxa, status: 'RECEBIDO', por: ctx.name,
    destino: { foto: d.foto, robo_ok: true, telegram: true },
  });
  return broadcast(`🤖 <b>Pedido #${p.id} na fila do robô</b>: pagar <b>Bs ${n(d.bob)}</b> (R$ ${n(d.brl)}${d.vip ? ` · ⭐ ${esc(d.vip.nome)}` : ''}), por ${esc(ctx.name)}.`);
}

async function botao(ctx, s, action, arg) {
  if (action === 'motivo') return direto.motivo(ctx, s, arg);
  if (action === 'cli' && s.step === 'cli') {
    if (arg === 'd') return direto.start(ctx, s);
    s.data.vip = arg === 'a' ? null : s.data.vips[Number(arg)];
    s.step = 'valor';
    return ask(ctx, '💵 Quantos <b>reais</b> o cliente mandou? Ex.: <code>1000</code>', [cancelRow(s)]);
  }
  if (action === 'ok' && s.step === 'ok') return fila(ctx, s);
  return null;
}

module.exports = { start, foto, valor, botao };
