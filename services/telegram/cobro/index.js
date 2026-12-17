// /cobrar gera um QR em bolivianos, /cobros lista os ultimos
const baneco = require('../../baneco.service');
const fmt = require('../format');
const { parseAmount } = require('../pix/parse');
const { sendPhoto } = require('../bot');
const { begin, end, btn, cancelRow, ask, esc } = require('../flow/session');
const store = require('./store');

const LABEL = { PENDING: '⏳ pendente', PAID: '✅ pago', CANCELED: '🚫 anulado', EXPIRED: '⌛ vencido' };
const bob = (v) => esc(fmt.money(v, 'BOB'));
const valorDe = (t) => parseAmount(String(t).replace(/^(bs|bob)\.?\s*/i, '').replace(/\s*(bs|bob)$/i, ''));
const dataBr = (d) => String(d).split('-').reverse().join('/');

const botoes = (c) => ({
  inline_keyboard: [[{ text: '🔄 Já pagou?', callback_data: `qr:ver:${c.id}` }, { text: '🚫 Anular', callback_data: `qr:x:${c.id}` }]],
});

async function gerar(ctx, amount, client) {
  try {
    const { cobro, png } = await store.criar({ chatId: ctx.chatId, name: ctx.name, amount, client });
    const teste = baneco.ENV === 'prd' ? '' : '🧪 <b>QR de teste, não manda pro cliente.</b>\n';
    const caption = `${teste}📲 <b>Cobro de ${bob(amount)}</b>${client ? `\n👤 ${esc(client)}` : ''}\n📅 Vence ${dataBr(cobro.due_date)}\n` +
      '<i>Aviso aqui quando pagarem.</i>';
    const res = await sendPhoto(ctx.chatId, png, caption, 'qr.png', botoes(cobro));
    if (!res.ok) await ctx.sendTo(ctx.chatId, '❌ O QR foi criado mas não consegui mandar a imagem. Anule em /cobros e gere outro.');
  } catch (err) {
    console.error('⚠️ /cobrar:', err.message);
    await ctx.sendTo(ctx.chatId, `❌ Não consegui gerar o QR.\n<i>${esc(String(err.message).slice(0, 200))}</i>`);
  }
}

// /cobrar sozinho pergunta, /cobrar 1500 Juan Perez vai direto
async function comando(ctx, text) {
  if (!baneco.configured()) return ctx.sendTo(ctx.chatId, '⚠️ Cobro por QR não configurado no servidor (variáveis BANECO_).');
  const m = text.match(/^\/cobrar(?:@\S+)?\s+((?:bs|bob)?\.?\s*[\d.,]+)(?:\s*(?:bs|bob)\b)?\s*(.*)$/is);
  if (m) {
    const v = valorDe(m[1]);
    if (v > 0) return gerar(ctx, v, m[2].replace(/\s+/g, ' ').trim().slice(0, 50));
  }
  const s = begin(ctx.chatId, 'cobro', 'amount');
  return ask(ctx, '📲 <b>Cobrar por QR</b>\n\nQuantos <b>bolivianos</b>?', [cancelRow(s)]);
}

async function cobroText(ctx, s, text) {
  if (s.step === 'amount') {
    const v = valorDe(text);
    if (!(v > 0)) return ask(ctx, '❌ Valor inválido. Ex.: <code>2.100</code>', [cancelRow(s)]);
    s.data.amount = v;
    s.step = 'name';
    return ask(ctx, '👤 Nome do cliente (aparece no pagamento):', [[btn(s, '⏭ Pular', 'semnome')], cancelRow(s)]);
  }
  end(ctx.chatId); // encerra antes de gerar pra nao sair 2 QR
  return gerar(ctx, s.data.amount, text.replace(/\s+/g, ' ').trim().slice(0, 50));
}

async function cobroButton(ctx, s, action) {
  if (action !== 'semnome' || s.step !== 'name') return;
  end(ctx.chatId);
  return gerar(ctx, s.data.amount, '');
}

async function listCobros(ctx) {
  const list = await store.listar();
  if (!list.length) return ctx.sendTo(ctx.chatId, 'Nenhum cobro ainda. Use /cobrar.');
  const lines = list.map((c) => `#${c.id} · <b>${bob(c.amount)}</b> · ${esc(c.client_name || 'sem nome')} · ${LABEL[c.status] || c.status}`);
  const rows = list.filter((c) => c.status === 'PENDING').map((c) => [
    { text: `🔄 Ver #${c.id}`, callback_data: `qr:ver:${c.id}` }, { text: `🚫 Anular #${c.id}`, callback_data: `qr:x:${c.id}` },
  ]);
  return ask(ctx, `📲 <b>Últimos cobros</b>\n\n${lines.join('\n')}`, rows.length ? rows : undefined);
}

// botoes qr:ver:id e qr:x:id
async function handleCallback(ctx, cb) {
  const [, acao, id] = String(cb.data).split(':');
  const answer = (text) => ctx.api('answerCallbackQuery', { callback_query_id: cb.id, text });
  try {
    const cobro = await store.buscar(id);
    if (!cobro) return answer('Cobro não encontrado.');
    const status = acao === 'x' ? await store.cancelar(cobro) : await store.refresh(cobro);
    await answer(`Cobro #${cobro.id}: ${LABEL[status] || status}`);
    if (acao === 'x' && status === 'CANCELED') await ctx.sendTo(ctx.chatId, `🚫 Cobro #${cobro.id} de ${bob(cobro.amount)} anulado.`);
  } catch (err) {
    console.error('⚠️ Botão do cobro:', err.message);
    await answer('Não consegui falar com o banco. Tente de novo.');
  }
}

module.exports = { comando, cobroText, cobroButton, listCobros, handleCallback };
