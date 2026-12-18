// nota fiscal pelo bot: /nota escolhe um pix, /notas lista o que ja saiu
const { Op } = require('sequelize');
const fmt = require('../format');
const nfse = require('../../nfse/dps');
const focus = require('../../nfse/focus');
const { begin, btn, cancelRow, ask, esc } = require('../flow/session');
const { Nota, PixOrder, ensureTable } = require('./store');
const { startNota, notaText, notaButton, startCancel, when, notConfigured } = require('./flow');
const { finish } = require('./emit');

const DAYS = 3;
const STATUS = { processando: '⏳', autorizado: '✅', erro: '❌', cancelado: '🚫' };

// botao que aparece depois de cada pix enviado
const offerButton = (orderId) => ({ inline_keyboard: [[{ text: '🧾 Emitir nota fiscal', callback_data: `nf:${orderId}` }]] });

// /nota: pix dos ultimos dias que ainda nao tem nota
async function pickPix(ctx) {
  if (!nfse.configured()) return notConfigured(ctx);
  await ensureTable();
  const since = new Date(Date.now() - DAYS * 86400000);
  const withNota = (await Nota.findAll({
    where: { ambiente: nfse.AMBIENTE, status: ['processando', 'autorizado'] }, attributes: ['pix_order_id'], raw: true,
  })).map((n) => n.pix_order_id);
  const list = await PixOrder.findAll({
    where: { status: 'SENT', createdAt: { [Op.gte]: since }, ...(withNota.length && { id: { [Op.notIn]: withNota } }) },
    order: [['createdAt', 'DESC']],
    limit: 15,
  });
  const s = begin(ctx.chatId, 'nota', 'pick', { ids: list.map((o) => o.id) });
  const avulsa = [btn(s, '📝 Nota avulsa (Pix fora da GOWD)', 'avulsa')];
  if (!list.length) return ask(ctx, `✅ Todos os Pix dos últimos ${DAYS} dias já têm nota.`, [avulsa, cancelRow(s)]);
  const label = (o) => `${when(o.createdAt)} · ${fmt.money(o.amount)} · ${o.client_name || o.receiver_name || o.pix_key}`;
  return ask(ctx, `🧾 <b>Emitir nota de qual Pix?</b> (últimos ${DAYS} dias, sem nota)`, [
    ...list.map((o, i) => [btn(s, label(o).slice(0, 60), 'pick', i)]),
    avulsa,
    cancelRow(s),
  ]);
}

// /notas: ultimas notas, e atualiza as que ainda estao processando
async function listNotas(ctx) {
  await ensureTable();
  const notas = await Nota.findAll({ where: { ambiente: nfse.AMBIENTE }, order: [['id', 'DESC']], limit: 10 });
  if (!notas.length) return ctx.sendTo(ctx.chatId, `Nenhuma nota emitida (${nfse.AMBIENTE}). Use /nota.`);
  for (const n of notas.filter((x) => x.status === 'processando')) {
    try {
      const r = await focus.consult(n.ref);
      if (r.status !== 'processando_autorizacao') await finish(ctx, n, r);
    } catch (err) {
      console.error('NFS-e /notas:', err.message);
    }
  }
  const lines = notas.map((n) =>
    `${STATUS[n.status] || '•'} ${n.numero ? `<b>${esc(n.numero)}</b>` : `DPS ${n.numero_dps}`} · ${esc(fmt.money(n.valor))} · ` +
    `${esc((n.tomador_nome || '').slice(0, 20))} · ${when(n.createdAt)}` + (n.status === 'erro' && n.erro ? `\n   <i>${esc(n.erro.slice(0, 120))}</i>` : ''));
  return ctx.sendTo(ctx.chatId, `🧾 <b>Últimas notas</b> (${nfse.AMBIENTE})\n\n${lines.join('\n')}`);
}

module.exports = { offerButton, pickPix, listNotas, startNota, startCancel, notaText, notaButton, configured: nfse.configured };
