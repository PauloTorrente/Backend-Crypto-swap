// conversa da nota: escolhe o pix, pede cpf/cnpj do tomador, mostra o resumo e emite
const fmt = require('../format');
const pix = require('../pix/parse');
const nfse = require('../../nfse/dps');
const { begin, current, end, btn, cancelRow, ask, esc } = require('../flow/session');
const { Nota, PixOrder, ensureTable, activeFor, avulsaIgual, valorFor } = require('./store');
const { emitNota, cancelNota } = require('./emit');
const avulsa = require('./avulsa');

const when = (d) => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Campo_Grande', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

// confere os digitos do cnpj
function validCnpj(c) {
  if (!/^\d{14}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
  const dv = (len) => {
    const w = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const s = w.reduce((t, n, i) => t + n * Number(c[i]), 0) % 11;
    return s < 2 ? 0 : 11 - s;
  };
  return dv(12) === Number(c[12]) && dv(13) === Number(c[13]);
}
const validDoc = (d) => (d.length === 11 ? pix.validCpf(d) : validCnpj(d));

function notConfigured(ctx) {
  const list = nfse.missing().map((k) => `• <code>${k}</code>: ${esc(nfse.REQUIRED[k])}`).join('\n');
  return ctx.sendTo(ctx.chatId, `⚠️ <b>Nota fiscal não configurada no servidor.</b>\nFalta no Render:\n${list}`);
}

// botao "emitir nota" de um pix enviado
async function startNota(ctx, orderId) {
  if (!nfse.configured()) return notConfigured(ctx);
  await ensureTable();
  const order = await PixOrder.findByPk(orderId);
  if (!order || order.status !== 'SENT') return ctx.sendTo(ctx.chatId, '❌ Esse Pix não foi enviado, não dá pra emitir nota.');
  const old = await activeFor(order.id);
  if (old) return ctx.sendTo(ctx.chatId, `ℹ️ Esse Pix já tem nota (${esc(old.numero || 'DPS ' + old.numero_dps)}, ${old.status}).`);
  const { valor, cambio } = await valorFor(order);
  const s = begin(ctx.chatId, 'nota', 'doc', {
    orderId: order.id, cambioId: cambio && cambio.id, valor, nome: order.client_kind === 'DIRETO' ? '' : order.client_name || '',
    keyDoc: ['CPF', 'CNPJ'].includes(order.key_type) ? nfse.digits(order.pix_key) : null,
    amount: Number(order.amount), bob: order.bob_amount ? Number(order.bob_amount) : null, at: order.createdAt,
  });
  if (!valor) {
    s.step = 'valor';
    return ask(ctx, `💸 Pix de <b>${esc(fmt.money(order.amount))}</b> sem lucro registrado.\nQual o <b>valor da nota</b> em reais?`, [cancelRow(s)]);
  }
  return askDoc(ctx, s);
}

function askDoc(ctx, s) {
  s.step = 'doc';
  const rows = s.data.keyDoc ? [[btn(s, `Usar ${s.data.keyDoc.length === 11 ? 'CPF' : 'CNPJ'} da chave Pix`, 'usekey')]] : [];
  return ask(ctx, '🧾 <b>Nota fiscal</b>\n\nManda o <b>CPF ou CNPJ</b> do cliente (tomador):', [...rows, cancelRow(s)]);
}

function askConfirm(ctx, s) {
  const d = s.data;
  if (!d.nome) { s.step = 'nome'; return ask(ctx, '👤 Nome completo (ou razão social) do cliente:', [cancelRow(s)]); }
  s.step = 'confirm';
  d.texto = nfse.descricao({
    nome: d.nome, valorTxt: fmt.money(d.valor), bobTxt: d.bob ? `Bs ${d.bob}` : '', dataTxt: when(d.at), pixTxt: fmt.money(d.amount),
  });
  const art = fmt.card(['=== NOTA FISCAL (NFS-e) ==='], [`R$ ${d.valor.toFixed(2).replace('.', ',')}`], [
    ['Tomador', d.nome],
    [d.doc.length === 11 ? 'CPF' : 'CNPJ', d.doc],
    ['Base', nfse.base() === 'total' ? 'total do Pix' : 'lucro do cambio'],
    ['Servico', process.env.NFSE_CODIGO_SERVICO],
    ['Ambiente', nfse.AMBIENTE],
  ]);
  const aviso = nfse.AMBIENTE === 'producao' ? '⚠️ <b>Produção: a nota vale de verdade.</b>' : '<i>Homologação: nota de teste, sem valor fiscal.</i>';
  return ask(ctx, fmt.wrapPre('🧾 <b>Emitir esta nota?</b>', art, `📝 ${esc(d.texto)}\n\n${aviso}`), [
    [btn(s, '✅ Emitir nota', 'emit')],
    cancelRow(s),
  ]);
}

async function notaText(ctx, s, text) {
  if (s.step.startsWith('av_')) return avulsa.texto(ctx, s, text);
  if (s.step === 'valor') {
    const v = pix.parseAmount(text);
    if (!(v > 0)) return ask(ctx, '❌ Valor inválido. Ex.: <code>45,90</code>', [cancelRow(s)]);
    s.data.valor = v;
    return askDoc(ctx, s);
  }
  if (s.step === 'doc') {
    const doc = nfse.digits(text);
    if (!validDoc(doc)) return ask(ctx, '❌ CPF/CNPJ inválido. Manda de novo:', [cancelRow(s)]);
    s.data.doc = doc;
    return askConfirm(ctx, s);
  }
  if (s.step === 'nome') {
    s.data.nome = text.replace(/\s+/g, ' ').trim().slice(0, 150);
    if (s.data.nome.length < 3 || !/\p{L}{2}/u.test(s.data.nome)) return ask(ctx, '❌ Isso não parece um nome. Manda o <b>nome completo</b> do cliente:', [cancelRow(s)]);
    return askConfirm(ctx, s);
  }
  if (s.step === 'motivo') {
    const motivo = text.trim();
    if (motivo.length < 15) return ask(ctx, 'O motivo precisa de pelo menos 15 letras. Manda de novo:', [cancelRow(s)]);
    const nota = await Nota.findByPk(s.data.notaId);
    end(ctx.chatId);
    return cancelNota(ctx, nota, motivo.slice(0, 255));
  }
  return ask(ctx, 'Use os botões acima, ou /cancelar.');
}

async function notaButton(ctx, s, action, arg) {
  if (action === 'usekey' && s.step === 'doc' && validDoc(s.data.keyDoc || '')) {
    s.data.doc = s.data.keyDoc;
    return askConfirm(ctx, s);
  }
  if (action === 'emit' && s.step === 'confirm') {
    const d = s.data;
    end(ctx.chatId);
    if (d.orderId && (await activeFor(d.orderId))) return ctx.sendTo(ctx.chatId, 'ℹ️ Esse Pix já tem nota.');
    if (!d.orderId && (await avulsaIgual(d))) return ctx.sendTo(ctx.chatId, 'ℹ️ Já tem nota avulsa com esse CPF/CNPJ e esse valor nas últimas 24h. Veja em /notas.');
    return emitNota(ctx, d);
  }
  if (action === 'pick' && s.step === 'pick') return startNota(ctx, s.data.ids[Number(arg)]);
  if (['avulsa', 'recebido'].includes(action) && s.step === 'pick') {
    return nfse.configured() ? avulsa.start(ctx, s.data.dia, action === 'recebido' ? 'recebido' : 'enviado') : notConfigured(ctx);
  }
}

// botao de cancelar uma nota autorizada: pede o motivo
async function startCancel(ctx, notaId) {
  await ensureTable();
  const nota = await Nota.findByPk(notaId);
  if (!nota || nota.status !== 'autorizado') return ctx.sendTo(ctx.chatId, 'ℹ️ Essa nota não está autorizada (ou já foi cancelada).');
  const s = begin(ctx.chatId, 'nota', 'motivo', { notaId: nota.id });
  return ask(ctx, `🚫 Cancelar a nota <b>${esc(nota.numero)}</b> (${esc(fmt.money(nota.valor))})?\nManda o <b>motivo</b> do cancelamento:`, [cancelRow(s)]);
}

module.exports = { startNota, notaText, notaButton, startCancel, current, when, notConfigured, askDoc, validDoc };
