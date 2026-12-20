// monta a conciliacao de um periodo com os lancamentos guardados: mesmo motor e mesmo excel do /conciliacion
const { Op } = require('sequelize');
const Lancamento = require('./lancamento.model');
const { BANKS } = require('../../api/conciliacion/conciliacion.config');
const { reconcile } = require('../../api/conciliacion/conciliacion.matcher');
const { validate } = require('../../api/conciliacion/conciliacion.validacion');
const { buildWorkbook } = require('../../api/conciliacion/conciliacion.workbook');
const prices = require('../../api/conciliacion/conciliacion.prices');
const { iso, local, DIA_MS } = require('./coleta');

const NOMES = { dia: 'do dia', semana: 'da semana', mes: 'do mês' };
const ABA = { GOWDW: 'GOWD', GOWDM: 'GOWD' }; // webhook e manual da gowd caem na aba GOWD

// dia = hoje, semana = desde domingo, mes = desde o dia 1 (tudo na hora local)
function periodo(tipo, agora = Date.now()) {
  const l = local(agora);
  const hoje = Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate());
  let ini = hoje;
  if (tipo === 'semana') ini = hoje - l.getUTCDay() * DIA_MS;
  if (tipo === 'mes') ini = Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), 1);
  return { tipo, nome: NOMES[tipo] || tipo, desde: iso(ini), hasta: iso(hoje), ini: new Date(ini), fim: new Date(hoje + DIA_MS) };
}

// com extrato da gowd usa so ele; sem, usa webhook + pix do bot (nunca os dois, pra nao duplicar)
async function lancamentos(p) {
  await Lancamento.ensure();
  const rows = await Lancamento.findAll({
    where: { data: { [Op.gte]: p.ini, [Op.lt]: p.fim } },
    order: [['data', 'ASC'], ['id', 'ASC']],
    raw: true,
  });
  const temExtrato = rows.some((r) => r.fonte === 'GOWD');
  return rows.filter((r) => r.fonte !== (temExtrato ? 'GOWDW' : 'GOWD'));
}

// linhas do banco -> formato que o matcher le (aba ECOPJ e GOWD, valor sempre na coluna D)
function parsedDe(rows, p) {
  const linha = {};
  const bank = rows.filter((r) => BANKS[ABA[r.fonte] || r.fonte]).map((r) => {
    const sheet = ABA[r.fonte] || r.fonte;
    const row = (linha[sheet] = (linha[sheet] || 1) + 1);
    return {
      id: `${sheet}!D${row}`, sheet, row, currency: BANKS[sheet].currency,
      date: new Date(r.data), hasTime: true, amount: Number(r.valor),
      type: r.tipo || '', counterparty: r.contraparte || '', balance: r.saldo == null ? null : Number(r.saldo),
    };
  });
  return { bank, p2p: [], linked: new Map(), history: {}, market: {}, generated: true, sources: [`automático: ${p.desde} a ${p.hasta}`] };
}

const soma = (list, f) => list.reduce((s, x) => s + (Number.isFinite(f(x)) ? f(x) : 0), 0);
const precoBrl = (c) => (c.recibido.moneda === 'BRL' ? c.precio_usdt_recibida : c.precio_usdt_entregada);

function totais(parsed, result) {
  const mov = (cur, sinal) => soma(parsed.bank.filter((t) => t.currency === cur && Math.sign(t.amount) === sinal), (t) => Math.abs(t.amount));
  const porDia = {};
  for (const c of result.cambios) porDia[c.fecha] = (porDia[c.fecha] || 0) + (c.utilidad_usdt * precoBrl(c) || 0);
  return {
    lucroUsdt: soma(result.cambios, (c) => c.utilidad_usdt),
    lucroBrl: soma(result.cambios, (c) => c.utilidad_usdt * precoBrl(c)),
    cambios: result.cambios.length,
    parcelados: result.cambios.filter((c) => c.parcelado).length,
    pendentes: result.pendientes.length,
    lancamentos: parsed.bank.length,
    bobIn: mov('BOB', 1), bobOut: mov('BOB', -1), brlIn: mov('BRL', 1), brlOut: mov('BRL', -1),
    porDia,
  };
}

// roda o motor; xlsx = true tambem gera a planilha
async function gerar(tipo, { xlsx = true, agora } = {}) {
  const p = periodo(tipo, agora);
  const parsed = parsedDe(await lancamentos(p), p);
  if (!parsed.bank.length) return { p, vazio: true };
  const { history, market, manualPrices } = await prices.loadDbPrices(parsed);
  Object.assign(parsed, { history, market });
  const result = reconcile(parsed, { useLinked: true, manualPrices });
  result.validacion = validate(parsed, result, { useLinked: true });
  result.resumen.validacion = result.validacion.resumen;
  const arquivo = xlsx ? Buffer.from(await buildWorkbook(parsed, result)) : null;
  return { p, parsed, result, totais: totais(parsed, result), arquivo };
}

module.exports = { periodo, gerar, parsedDe, totais };
