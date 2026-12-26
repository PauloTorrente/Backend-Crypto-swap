// /pagarbob: cliente mandou reais, a equipe manda o QR dele e o robo do celular paga os bolivianos
const { begin, end, btn, cancelRow, ask, esc, nomeValido } = require('./flow/session');
const { broadcast } = require('./bot');
const { codigoCerto } = require('./flow/codigo');
const direto = require('./pagarbob.direto');
const { parseAmount } = require('./pix/parse');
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
  return ask(ctx, '👤 <b>De quem é?</b> Se não é câmbio (dívida, compra), use a transferência direta.', [...s.data.vips.map((v, i) => [btn(s, `⭐ ${v.nome}`.slice(0, 40), 'cli', i)]), [btn(s, '💱 Câmbio avulso', 'cli', 'a')], [btn(s, '🧾 Transferência direta (sem câmbio)', 'cli', 'd')], cancelRow(s)]);
}

function pedirBob(ctx, s) {
  s.step = 'bob';
  return ask(ctx, '💱 Quantos <b>bolivianos</b> o robô vai mandar? Ex.: <code>1000</code>', [cancelRow(s)]);
}

const lerValor = (t) => parseAmount(String(t).trim().replace(/^(r\$|bs|bob|brl)\.?\s*/i, '').replace(/\s*(bs|bob|brl|reais|bolivianos)\.?$/i, ''));

// o negocio ja foi fechado com o cliente: pergunta os dois valores, igual ao /pix
async function valor(ctx, s, text) {
  if (['dvalor', 'dmotivo', 'dtotp'].includes(s.step)) return direto.texto(ctx, s, text);
  if (s.step === 'totp') return codigo(ctx, s, text);
  if (s.step === 'nome') {
    const nome = text.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!nomeValido(nome)) return ask(ctx, '❌ Manda o <b>nome e sobrenome</b> do cliente (sai no comprovante):', [cancelRow(s)]);
    s.data.nome = nome;
    return pedirBob(ctx, s);
  }
  if (s.step !== 'bob' && s.step !== 'brl') return ask(ctx, 'Use os botões, ou /cancelar.');
  const v = lerValor(text);
  if (!(v > 0)) return ask(ctx, '❌ Manda só o valor. Ex.: <code>1000</code> ou <code>1.250,50</code>', [cancelRow(s)]);
  if (s.step === 'bob') {
    s.data.bob = v;
    s.step = 'brl';
    return ask(ctx, '💵 E quantos <b>reais</b> o cliente mandou?', [cancelRow(s)]);
  }
  s.data.brl = v;
  return conferir(ctx, s);
}

// mostra o cambio e o lucro; lucro ruim nao trava, so avisa e pede o codigo
async function conferir(ctx, s) {
  const { bob, brl, vip, nome } = s.data;
  const { mid } = await estado.mercado();
  const taxa = bob / brl;
  const ganho = brl - bob / mid; // em reais, pelo mercado
  const usdt = await faixa.usdt({ brl: Math.max(brl, bob / mid) }); // o lado maior, pra um valor errado nao escapar do codigo
  s.data.taxa = Number(taxa.toFixed(6));
  const avisos = [];
  if (Math.abs(taxa / mid - 1) > 0.1) avisos.push(`⚠️ <b>Muito longe do mercado</b> (${n(mid, 4)}). Confere se não trocou reais com bolivianos.`);
  else if (ganho < 0) avisos.push('🚨 <b>Esse câmbio dá prejuízo.</b>');
  else if (mid - taxa < semaforo.MIN() - 1e-6) avisos.push(`🔴 <b>Lucro baixo</b>: ${n(mid - taxa, 3)} por real (mínimo ${n(semaforo.MIN(), 3)}).`);
  const resumo = `📤 Robô paga: <b>Bs ${n(bob)}</b>\n📥 Cliente mandou: <b>R$ ${n(brl)}</b>${vip ? ` · ⭐ ${esc(vip.nome)}` : ` · 👤 ${esc(nome)}`}\n💱 Câmbio: ${n(taxa, 4)} · lucro <b>R$ ${n(ganho)}</b>\n≈ ${n(usdt, 0)} USDT${avisos.length ? `\n\n${avisos.join('\n')}` : ''}`;
  if (usdt >= faixa.PESSOAL()) { end(ctx.chatId); return ctx.sendTo(ctx.chatId, `${resumo}\n\n🙋 A partir de ${faixa.PESSOAL()} USDT é atendimento pessoal: pague na mão.`); }
  if (usdt > faixa.AUTO() || avisos.length) {
    s.step = 'totp';
    return ask(ctx, `${resumo}\n\n🔐 ${avisos.length ? 'Se é isso mesmo' : `Acima de ${faixa.AUTO()} USDT`}, manda o <b>código do Authenticator</b> para o robô pagar.`, [cancelRow(s)]);
  }
  s.step = 'ok';
  return ask(ctx, `${resumo}\n\nConfere com o Pix que caiu?`, [[btn(s, '✅ Sim, robô paga', 'ok')], cancelRow(s)]);
}

async function codigo(ctx, s, text) {
  return (await codigoCerto(ctx, s, text)) ? fila(ctx, s) : null;
}

// cria o pedido ja recebido e liberado: o robo pega na proxima volta (15s)
async function fila(ctx, s) {
  if (!end(ctx.chatId)) return null; // ja entrou na fila
  const d = s.data;
  const r = d.vip ? await contatos.achar({ telefone: d.vip.tel }) : await contatos.achar({ user_id: 'telegram-avulso', perfil: 'Avulso (Telegram)' });
  if (r.novo && d.vip) await r.c.update({ perfil: d.vip.nome });
  await ensure();
  const p = await Pedido.create({
    contato_id: r.c.id, recebe: 'BRL', bob: d.bob, brl: d.brl, taxa: d.taxa, status: 'RECEBIDO', por: ctx.name,
    destino: { foto: d.foto, robo_ok: true, telegram: true, cliente: d.nome },
  });
  return broadcast(`🤖 <b>Pedido #${p.id} na fila do robô</b>: pagar <b>Bs ${n(d.bob)}</b> (R$ ${n(d.brl)}${d.vip ? ` · ⭐ ${esc(d.vip.nome)}` : ` · 👤 ${esc(d.nome)}`}), por ${esc(ctx.name)}.`);
}

async function botao(ctx, s, action, arg) {
  if (action === 'motivo') return direto.motivo(ctx, s, arg);
  if (action === 'cli' && s.step === 'cli') {
    if (arg === 'd') return direto.start(ctx, s);
    s.data.vip = arg === 'a' ? null : s.data.vips[Number(arg)];
    if (s.data.vip) return pedirBob(ctx, s);
    s.step = 'nome';
    return ask(ctx, '👤 Manda o <b>nome completo</b> do cliente (sai no comprovante):', [cancelRow(s)]);
  }
  if (action === 'ok' && s.step === 'ok') return fila(ctx, s);
  return null;
}

module.exports = { start, foto, valor, botao };
