// manda a nota pra focus, espera autorizar e devolve o pdf no chat
const fmt = require('../format');
const focus = require('../../nfse/focus');
const nfse = require('../../nfse/dps');
const { Nota, ensureTable, nextNumero } = require('./store');

const POLL_MS = 4000;
const POLL_MAX = 25; // ~100s esperando a prefeitura/sefin
const esc = fmt.escapeHtml;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// cria a linha no banco e manda o dps
async function emitNota(ctx, d) {
  await ensureTable();
  const nota = await Nota.create({
    ambiente: nfse.AMBIENTE,
    numero_dps: await nextNumero(),
    pix_order_id: d.orderId,
    cambio_id: d.cambioId || null,
    chat_id: String(ctx.chatId),
    pedido_por: ctx.name,
    tomador_doc: d.doc,
    tomador_nome: d.nome,
    valor: d.valor,
    descricao: d.texto,
  });
  await nota.update({ ref: `dj-${nfse.AMBIENTE[0]}-${nota.id}` });
  try {
    const dps = nfse.buildDps({ numero: nota.numero_dps, doc: d.doc, nome: d.nome, valor: d.valor, texto: d.texto, competencia: d.at });
    await focus.emit(nota.ref, dps);
  } catch (err) {
    await nota.update({ status: 'erro', erro: err.message });
    return ctx.sendTo(ctx.chatId, `❌ <b>Nota recusada</b> (DPS ${nota.numero_dps}):\n${esc(err.message)}`);
  }
  const res = await ctx.sendTo(ctx.chatId, `⏳ Nota de <b>${esc(fmt.money(nota.valor))}</b> para ${esc(nota.tomador_nome)} enviada, esperando autorização...`);
  const r = await waitNota(ctx, nota);
  const j = await res.json().catch(() => null); // chegou o resultado: o "esperando" sai
  if (j && j.result) await ctx.api('deleteMessage', { chat_id: ctx.chatId, message_id: j.result.message_id }).catch((err) => console.error('⚠️ Nota:', err.message));
  return r;
}

// consulta ate sair autorizada ou com erro
async function waitNota(ctx, nota, tries = POLL_MAX) {
  for (let i = 0; i < tries; i++) {
    await sleep(POLL_MS);
    let r;
    try { r = await focus.consult(nota.ref); } catch (err) { console.error('NFS-e consulta:', err.message); continue; }
    if (r.status !== 'processando_autorizacao') return finish(ctx, nota, r);
  }
  return ctx.sendTo(ctx.chatId, `⏳ A nota DPS ${nota.numero_dps} ainda está processando. Veja depois em /notas.`);
}

// guarda o resultado e manda o pdf
async function finish(ctx, nota, r) {
  if (r.status === 'autorizado') {
    await nota.update({ status: 'autorizado', numero: r.numero, codigo_verificacao: r.codigo_verificacao, url_danfse: r.url_danfse, url: r.url, erro: null });
    const caption = `🧾 <b>NFS-e ${esc(r.numero || '')}</b> · ${esc(fmt.money(nota.valor))}\n${esc(nota.tomador_nome)}` +
      (nota.ambiente !== 'producao' ? '\n<i>(homologação, sem valor fiscal)</i>' : '');
    const link = r.url ? `\n<a href="${esc(r.url)}">Ver no portal nacional</a>` : '';
    const teclado = { inline_keyboard: [[{ text: '❌ Cancelar esta nota', callback_data: `nfx:${nota.id}` }]] };
    if (r.url_danfse) { // pdf, link e botao numa mensagem so
      const doc = await ctx.api('sendDocument', { chat_id: ctx.chatId, document: r.url_danfse, caption: `✅ ${caption}${link}`, parse_mode: 'HTML', reply_markup: teclado });
      if (doc.ok) return doc;
    }
    return ctx.api('sendMessage', {
      chat_id: ctx.chatId,
      parse_mode: 'HTML',
      text: `✅ ${caption}${link}`,
      disable_web_page_preview: true,
      reply_markup: teclado,
    });
  }
  if (r.status === 'cancelado') return nota.update({ status: 'cancelado' });
  const erro = focus.errorText(r);
  await nota.update({ status: 'erro', erro });
  return ctx.sendTo(ctx.chatId, `❌ <b>Nota não autorizada</b> · ${esc(nota.tomador_nome)} (DPS ${nota.numero_dps}):\n${esc(erro)}`);
}

async function cancelNota(ctx, nota, motivo) {
  try {
    await focus.cancel(nota.ref, motivo);
    await nota.update({ status: 'cancelado', erro: null });
    return ctx.sendTo(ctx.chatId, `🚫 Nota <b>${esc(nota.numero || nota.numero_dps)}</b> cancelada.`);
  } catch (err) {
    return ctx.sendTo(ctx.chatId, `❌ Não consegui cancelar: ${esc(err.message)}`);
  }
}

module.exports = { emitNota, waitNota, finish, cancelNota };
