// junta os lancamentos do banco economico e da gowd na tabela conc_lancamentos (sem avisar ninguem)
const { Op } = require('sequelize');
const Lancamento = require('./lancamento.model');
const baneco = require('../baneco.service');
const gowd = require('../gowd.service');

const LOCAL_MS = 4 * 3600000; // bolivia e campo grande sao utc-4
const DIA_MS = 86400000;
const local = (d) => new Date(new Date(d).getTime() - LOCAL_MS); // utc -> hora local gravada como utc
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const nome = (p) => String((p && (p.name || p.fullName)) || '').trim();

async function salvar(rows) {
  await Lancamento.ensure();
  const ok = rows.filter((r) => r.ref && Number.isFinite(r.valor) && r.valor && !Number.isNaN(+r.data));
  if (ok.length) await Lancamento.bulkCreate(ok, { ignoreDuplicates: true });
  return ok.length;
}

// extrato do banco economico em pedacos de 7 dias (desde e hasta = AAAA-MM-DD, hora da bolivia)
async function doBanco(desde, hasta) {
  if (!baneco.configured()) return 0;
  let n = 0;
  for (let ini = new Date(`${desde}T00:00:00Z`); iso(ini) <= hasta; ini = new Date(+ini + 7 * DIA_MS)) {
    const fim = iso(Math.min(+ini + 6 * DIA_MS, +new Date(`${hasta}T00:00:00Z`)));
    const { movs } = await baneco.queryMovements({ startDate: iso(ini), endDate: fim });
    n += await salvar(movs.filter((m) => m.transactionId != null && m.date).map((m) => ({
      fonte: 'ECOPJ',
      ref: String(m.transactionId),
      data: new Date(`${m.date}T${String(m.time || '00:00:00').slice(0, 8)}Z`),
      valor: Math.abs(Number(m.amount)) * (m.transactionType === 'C' ? 1 : -1),
      tipo: String(m.description || '').trim().slice(0, 120),
      contraparte: String(m.clienteNote || '').trim().slice(0, 255),
    })));
  }
  return n;
}

// extrato da gowd (precisa GOWD_ACCOUNT_ID); tarifa vira linha propria
async function doGowd(desde) {
  const items = await gowd.statements(new Date(`${desde}T00:00:00Z`).getTime() + LOCAL_MS);
  if (!items) return 0;
  return salvar(items.map((it) => {
    const valor = Number(it.amount && it.amount.value !== undefined ? it.amount.value : it.amount);
    const tarifa = /FEE|TARIFA|TAX/i.test(String(it.operationType || ''));
    const cp = it.counterparty || {};
    const base = it.orderId || it.endToEndId || it.transactionId;
    return {
      fonte: 'GOWD',
      ref: String(tarifa ? `${base}:fee:${it.transactionId || ''}` : base || ''),
      data: local(it.transactionDate || it.createdAt),
      valor,
      tipo: tarifa ? 'Tarifa Pix (GOWD)' : `${valor > 0 ? 'Pix recebido' : 'Pix enviado'} (GOWD)`,
      contraparte: [nome(cp), cp.bankName].filter(Boolean).join(' · ').slice(0, 255),
    };
  }));
}

// pix pago que chegou pelo webhook da gowd (entrada ou saida)
async function doWebhook(p, dir) {
  if (!p || p.status !== 'PAID' || !dir) return 0;
  const v = Math.abs(Number((p.amount || {}).value));
  const quem = (dir === 'out' ? p.receiver : p.payer) || {};
  return salvar([{
    fonte: 'GOWDW',
    ref: String(p.id || p.endToEndId || ''),
    data: local(p.paidAt || p.updatedAt || Date.now()),
    valor: dir === 'out' ? -v : v,
    tipo: `${dir === 'out' ? 'Pix enviado' : 'Pix recebido'} (GOWD)`,
    contraparte: [nome(quem), quem.bank && (quem.bank.name || quem.bank.ispb)].filter(Boolean).join(' · ').slice(0, 255),
  }]);
}

// pix que o bot mandou: cobre as saidas de antes do webhook ser guardado
async function doPixBot(desde) {
  const { PixOrder } = require('../telegram/pix');
  const ini = new Date(new Date(`${desde}T00:00:00Z`).getTime() + LOCAL_MS);
  const rows = await PixOrder.findAll({ where: { status: 'SENT', createdAt: { [Op.gte]: ini } }, raw: true });
  return salvar(rows.filter((o) => o.gowd_id).map((o) => ({
    fonte: 'GOWDW',
    ref: String(o.gowd_id),
    data: local(o.updatedAt || o.createdAt),
    valor: -Math.abs(Number(o.amount)),
    tipo: 'Pix enviado (GOWD)',
    contraparte: String(o.client_name || o.receiver_name || o.pix_key || '').slice(0, 255),
  })));
}

// roda tudo de desde ate hoje; cada fonte que falhar so vai pro log
async function coletar(desde, hasta = iso(local(Date.now()))) {
  const out = {};
  for (const [k, fn] of [['banco', () => doBanco(desde, hasta)], ['gowd', () => doGowd(desde)], ['pixBot', () => doPixBot(desde)]]) {
    try { out[k] = await fn(); } catch (err) { out[k] = `erro: ${err.message}`; }
  }
  return out;
}

module.exports = { coletar, doWebhook, iso, local, LOCAL_MS, DIA_MS };
