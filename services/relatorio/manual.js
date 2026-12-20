// /lancamento: registra na mao um movimento de conta que o bot nao le (picpay, fidu, stone...) pra entrar no /relatorio
const Lancamento = require('./lancamento.model');
const { local } = require('./coleta');

// conta digitada -> aba da conciliacao (gowd manual tem fonte propria pra nunca ser descartada)
const CONTAS = { picpay: 'PICPAY', fidu: 'FIDU', stone: 'STONE', ecopf: 'ECOPF', ecopj: 'ECOPJ', gowd: 'GOWDM' };
const MOEDA = { PICPAY: 'R$', FIDU: 'R$', STONE: 'R$', GOWDM: 'R$', ECOPF: 'Bs', ECOPJ: 'Bs' };

const AJUDA = [
  '📝 <b>Lançamento manual</b> (entra no /relatorio)',
  '',
  '<code>/lancamento picpay -29800 18/12 14:27 Matheus Portella</code>',
  '• conta: ' + Object.keys(CONTAS).join(', '),
  '• valor: negativo = saiu, positivo = entrou',
  '• data e hora: DD/MM HH:MM (hora local)',
  '',
  'Apagar: <code>/lancamento apagar 12</code>',
].join('\n');

// "29.800,50" / "-29800" / "29800.5" -> numero
function valor(txt) {
  const s = String(txt).replace(/[R$Bs\s]/gi, '');
  // virgula decimal ou ponto de milhar (29.800) -> tira os pontos
  const n = /,\d{1,2}$/.test(s) || /^-?\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  return Number(n);
}

// DD/MM[/AAAA] HH:MM -> hora local gravada como utc; sem ano usa o ultimo que ja passou
function quando(dia, hora) {
  const d = String(dia).match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  const h = String(hora || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!d || !h) return null;
  const hoje = local(Date.now());
  let ano = d[3] ? Number(d[3].length === 2 ? `20${d[3]}` : d[3]) : hoje.getUTCFullYear();
  let dt = new Date(Date.UTC(ano, d[2] - 1, d[1], h[1], h[2]));
  if (!d[3] && dt > hoje) dt = new Date(Date.UTC(--ano, d[2] - 1, d[1], h[1], h[2]));
  return dt.getUTCDate() === Number(d[1]) && dt.getUTCHours() === Number(h[1]) ? dt : null;
}

const br = (r) => `${MOEDA[r.fonte] || ''} ${Number(r.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;
const fdata = (d) => new Date(d).toISOString().slice(0, 16).replace(/(\d+)-(\d+)-(\d+)T/, '$3/$2 ');

async function listar(ctx) {
  await Lancamento.ensure();
  const rows = await Lancamento.findAll({ where: { ref: { [require('sequelize').Op.like]: 'man:%' } }, order: [['id', 'DESC']], limit: 10, raw: true });
  const lista = rows.map((r) => `#${r.id} · ${r.fonte} · ${br(r)} · ${fdata(r.data)} · ${r.contraparte || '-'}`);
  return ctx.sendTo(ctx.chatId, `${AJUDA}${lista.length ? `\n\n<b>Últimos manuais</b>\n${lista.join('\n')}` : ''}`);
}

async function comando(ctx, text) {
  const partes = text.trim().split(/\s+/).slice(1);
  if (!partes.length) return listar(ctx);
  await Lancamento.ensure();

  if (partes[0] === 'apagar') {
    const r = await Lancamento.findByPk(Number(partes[1]));
    if (!r || !String(r.ref).startsWith('man:')) return ctx.sendTo(ctx.chatId, '❌ Lançamento manual não encontrado (só os manuais podem ser apagados).');
    await r.destroy();
    return ctx.sendTo(ctx.chatId, `🗑️ Apagado: #${r.id} · ${r.fonte} · ${br(r)} · ${fdata(r.data)}`);
  }

  const [conta, v, dia, hora, ...nome] = partes;
  const fonte = CONTAS[String(conta).toLowerCase()];
  const num = valor(v);
  const data = quando(dia, hora);
  if (!fonte || !Number.isFinite(num) || !num || !data) return ctx.sendTo(ctx.chatId, `❌ Não entendi.\n\n${AJUDA}`);

  const r = await Lancamento.create({
    fonte, ref: `man:${Date.now()}`, data, valor: Math.round(num * 100) / 100,
    tipo: `Manual (${ctx.name})`.slice(0, 120), contraparte: nome.join(' ').slice(0, 255),
  });
  return ctx.sendTo(ctx.chatId, `✅ Lançamento #${r.id} guardado: <b>${fonte}</b> · ${br(r)} · ${fdata(data)} · ${nome.join(' ') || '-'}\nJá entra no próximo /relatorio.`);
}

module.exports = { comando, valor, quando };
