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

// "05/12" ou "05/12/2026" vira o dia inteiro em campo grande (utc-4); sem ano, o ultimo que ja passou
function lerDia(text) {
  const m = String(text || '').match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (!m) return null;
  const [d, mes] = [Number(m[1]), Number(m[2])];
  let ano = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : new Date().getUTCFullYear();
  let ini = Date.UTC(ano, mes - 1, d, 4);
  if (!m[3] && ini > Date.now()) ini = Date.UTC(--ano, mes - 1, d, 4);
  const dt = new Date(ini);
  if (dt.getUTCDate() !== d || dt.getUTCMonth() !== mes - 1) return 'invalido';
  return { ini: dt, fim: new Date(ini + 86400000), txt: `${String(d).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${ano}` };
}

// /nota: pix dos ultimos dias sem nota; /nota 05/12: pix daquele dia
async function pickPix(ctx, text) {
  if (!nfse.configured()) return notConfigured(ctx);
  const dia = lerDia(text);
  if (dia === 'invalido') return ctx.sendTo(ctx.chatId, '❌ Data inválida. Ex.: <code>/nota 05/12</code> ou <code>/nota 05/12/2026</code>');
  await ensureTable();
  const since = dia ? dia.ini : new Date(Date.now() - DAYS * 86400000);
  const periodo = dia ? `de ${dia.txt}` : `dos últimos ${DAYS} dias`;
  const withNota = (await Nota.findAll({
    where: { ambiente: nfse.AMBIENTE, status: ['processando', 'autorizado'] }, attributes: ['pix_order_id'], raw: true,
  })).map((n) => n.pix_order_id).filter(Boolean); // avulsa nao tem pix, e o null no NOT IN zerava a lista
  const list = await PixOrder.findAll({
    where: { status: 'SENT', createdAt: { [Op.gte]: since, ...(dia && { [Op.lt]: dia.fim }) }, ...(withNota.length && { id: { [Op.notIn]: withNota } }) },
    order: [['createdAt', 'DESC']],
    limit: dia ? 30 : 15,
  });
  const s = begin(ctx.chatId, 'nota', 'pick', { ids: list.map((o) => o.id), dia: dia && dia.ini });
  const avulsa = [btn(s, '📝 Pix enviado fora da GOWD', 'avulsa')];
  const recebido = [btn(s, '📥 Pix recebido (pagamos em Bs)', 'recebido')];
  if (!list.length) return ask(ctx, `✅ Todos os Pix ${periodo} já têm nota.`, [avulsa, recebido, cancelRow(s)]);
  const label = (o) => `${when(o.createdAt)} · ${fmt.money(o.amount)} · ${o.client_name || o.receiver_name || o.pix_key}`;
  return ask(ctx, `🧾 <b>Emitir nota de qual Pix?</b> (${periodo}, sem nota)\n<i>Outro dia: /nota 05/12</i>`, [
    ...list.map((o, i) => [btn(s, label(o).slice(0, 60), 'pick', i)]),
    avulsa,
    recebido,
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
