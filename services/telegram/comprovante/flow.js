// conversa do comprovante de ordem USDT: manda a planilha, escolhe a ordem e o cliente
const fmt = require('../format');
const { begin, end, btn, cancelRow, ask, esc } = require('../flow/session');
const { sendPhoto } = require('../bot');
const { parseFiles } = require('../../../api/conciliacion/conciliacion.sources');
const { comprovanteP2P } = require('../../receipt.p2p');
const zap = require('../../zap/api');
const { Contato, ensure, rotulo } = require('../../zap/contatos');

const EXCH = { BNB: 'Binance', BNBPF: 'Binance', BYBIT: 'Bybit' };
const nomeEx = (o) => EXCH[o.sheet] || o.sheet || 'P2P';
// hora da bolivia, igual aparece na exchange
const when = (d) => new Date(d).toLocaleString('pt-BR', { timeZone: 'UTC', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const qtd = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 });

// baixa o xlsx (o downloadFile do bot so aceita imagem/pdf)
async function baixar(ctx, doc) {
  const info = await (await ctx.api('getFile', { file_id: doc.file_id })).json();
  if (!info.ok) throw new Error('não consegui baixar a planilha do Telegram');
  const res = await fetch(`https://api.telegram.org/file/bot${process.env.TELEGRAM_BOT_TOKEN}/${info.result.file_path}`, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`download falhou (HTTP ${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

function start(ctx) {
  const s = begin(ctx.chatId, 'comprovante', 'file');
  return ask(ctx, '🧾 <b>Comprovante de ordem USDT</b>\n\nManda a <b>planilha</b> de ordens P2P (Binance/Bybit) ou o Relatorio de lucro.', [cancelRow(s)]);
}

async function compFile(ctx, s, msg) {
  const doc = msg.document;
  if (s.step !== 'file') return ask(ctx, 'Use os botões, ou /cancelar.');
  if (!doc || !/sheet|excel|\.xlsx?$|\.xls$/i.test(`${doc.mime_type || ''} ${doc.file_name || ''}`)) return ask(ctx, '❌ Manda a planilha em .xlsx ou .xls.', [cancelRow(s)]);
  await ask(ctx, '⏳ Lendo a planilha...');
  const buffer = await baixar(ctx, doc);
  const parsed = await parseFiles([{ name: doc.file_name || 'ordens.xlsx', buffer }]);
  const ordens = (parsed.p2p || []).filter((o) => o.usdt > 0 && o.price > 0).sort((a, b) => b.date - a.date).slice(0, 15);
  if (!ordens.length) { end(ctx.chatId); return ctx.sendTo(ctx.chatId, '❌ Não achei ordens P2P completas nessa planilha.'); }
  s.data.ordens = ordens;
  s.step = 'ord';
  const label = (o) => `${when(o.date)} · ${nomeEx(o)} · ${o.side} · ${qtd(o.usdt)} USDT`;
  return ask(ctx, `🧾 <b>Qual ordem?</b> (${ordens.length} achadas)`, [...ordens.map((o, i) => [btn(s, label(o).slice(0, 60), 'ord', i)]), cancelRow(s)]);
}

async function pedirCliente(ctx, s) {
  await ensure();
  const libs = (await Contato.findAll({ order: [['id', 'DESC']], limit: 60 })).filter((c) => c.telefone && zap.liberado(c.telefone)).slice(0, 10);
  s.data.cli = libs.map((c) => ({ telefone: c.telefone, nome: rotulo(c) }));
  if (!s.data.cli.length) { s.step = 'nome'; return ask(ctx, '👤 Nenhum contato liberado no WhatsApp. Manda o <b>nome do cliente</b> pra sair no comprovante:', [cancelRow(s)]); }
  s.step = 'cli';
  return ask(ctx, '👤 <b>Mandar pra qual cliente?</b>', [...s.data.cli.map((c, i) => [btn(s, c.nome.slice(0, 40), 'cli', i)]), [btn(s, '✍️ Digitar o nome', 'nome')], cancelRow(s)]);
}

async function mostrar(ctx, s) {
  const o = s.data.ordem;
  const png = comprovanteP2P(o, { name: s.data.clienteNome });
  const cap = `🧾 Ordem ${nomeEx(o)} · ${qtd(o.usdt)} USDT por ${fmt.money(o.amount)}`;
  if (!s.data.clienteTel) { end(ctx.chatId); return sendPhoto(ctx.chatId, png, `${cap}\n\nSem WhatsApp ligado: te mandei só aqui, encaminhe manualmente.`, 'comprovante.png'); }
  s.step = 'send';
  const kb = { inline_keyboard: [[btn(s, '✅ Enviar ao cliente', 'send')], [btn(s, 'Só pra mim', 'x')]] };
  return sendPhoto(ctx.chatId, png, `${cap}\n\nMandar pro WhatsApp de <b>${esc(s.data.clienteNome)}</b>?`, 'comprovante.png', kb);
}

async function compButton(ctx, s, action, arg) {
  if (action === 'ord') {
    s.data.ordem = (s.data.ordens || [])[Number(arg)];
    if (!s.data.ordem) return ctx.sendTo(ctx.chatId, 'Essa ordem sumiu. /comprovante pra recomeçar.');
    return pedirCliente(ctx, s);
  }
  if (action === 'cli') {
    const c = (s.data.cli || [])[Number(arg)];
    if (!c) return ctx.sendTo(ctx.chatId, 'Contato sumiu. /cancelar e recomece.');
    s.data.clienteNome = c.nome;
    s.data.clienteTel = c.telefone;
    return mostrar(ctx, s);
  }
  if (action === 'nome') { s.step = 'nome'; return ask(ctx, '👤 Manda o <b>nome do cliente</b>:', [cancelRow(s)]); }
  if (action === 'send' && s.step === 'send') {
    end(ctx.chatId);
    if (!zap.configured()) return ctx.sendTo(ctx.chatId, '⚠️ WhatsApp não configurado no servidor.');
    const png = comprovanteP2P(s.data.ordem, { name: s.data.clienteNome });
    await zap.imagem({ telefone: s.data.clienteTel }, png, 'Aqui está o comprovante da sua ordem. Obrigado por confiar na Don Juan! 🎉');
    return ctx.sendTo(ctx.chatId, `✅ Comprovante enviado pro WhatsApp de ${esc(s.data.clienteNome)}.`);
  }
}

async function compText(ctx, s, text) {
  if (s.step === 'nome') {
    s.data.clienteNome = text.replace(/\s+/g, ' ').trim().slice(0, 120);
    if (s.data.clienteNome.length < 2) return ask(ctx, 'Manda o nome do cliente:', [cancelRow(s)]);
    s.data.clienteTel = null;
    return mostrar(ctx, s);
  }
  return ask(ctx, 'Manda a planilha, ou use os botões. /cancelar pra sair.');
}

module.exports = { start, compFile, compText, compButton };
