// vigia da conta do Banco Economico: avisa entradas e saidas no telegram, tipo o gowd
const { DataTypes } = require('sequelize');
const sequelize = require('../../config/database');
const fmt = require('./format');
const { broadcast } = require('./bot');
const { jaMostrado } = require('./repetido');
const baneco = require('../baneco.service');

const Config = require('../../api/telegram/config.model')(sequelize, DataTypes);
const CHAVE = `baneco_mov_visto_${baneco.ENV}`; // teste e producao tem numeros diferentes, guarda o maior transactionId ja avisado
const POLL_MS = Number(process.env.BANECO_MOV_MS || 120000);
const BOLIVIA_MS = 4 * 3600000; // utc-4
const dia = (n = 0) => new Date(Date.now() - BOLIVIA_MS + n * 86400000).toISOString().slice(0, 10);

let pronto = false;
async function ensure() {
  if (pronto) return;
  await Config.sync();
  pronto = true;
}

const lerVisto = async () => { await ensure(); const c = await Config.findByPk(CHAVE); return c ? Number(c.valor) || 0 : null; };
const salvarVisto = (id) => Config.upsert({ chave: CHAVE, valor: String(id), por: 'baneco' });

// monta o aviso de um movimento (C = entrada, D = saida)
function aviso(m, header) {
  const entrada = m.transactionType === 'C';
  const titulo = entrada ? '💚 <b>Entrada na conta</b>' : '🔴 <b>Saída da conta</b>';
  const valor = `${entrada ? '+' : '-'} ${fmt.money(Math.abs(Number(m.amount)), 'BOB')}`;
  const quem = m.clienteNote ? `\n👤 ${fmt.escapeHtml(m.clienteNote)}` : '';
  const desc = m.description ? `\n📝 ${fmt.escapeHtml(m.description)}` : '';
  const saldo = header && header.balanceAvailable != null ? `Saldo ${fmt.money(header.balanceAvailable, 'BOB')} · ` : '';
  const quando = `${String(m.date).split('-').reverse().join('/')} ${m.time || ''}`.trim();
  const teste = baneco.ENV === 'prd' ? '' : '🧪 <b>Ambiente de teste</b>\n';
  return `${teste}${titulo}: <b>${valor}</b>${quem}${desc}\n<i>${saldo}${quando}</i>`;
}

// olha os ultimos 2 dias e avisa so o que tem transactionId novo
async function conferir() {
  if (!baneco.configured()) return;
  const visto = await lerVisto();
  const { header, movs } = await baneco.queryMovements({ startDate: dia(-1), endDate: dia(0) });
  const comId = movs.filter((m) => Number.isFinite(Number(m.transactionId)));
  if (!comId.length) return;
  const max = Math.max(...comId.map((m) => Number(m.transactionId)));
  if (visto === null) return salvarVisto(max); // primeira vez: so marca o ponto de partida, sem avisar o historico
  const novos = comId.filter((m) => Number(m.transactionId) > visto).sort((a, b) => a.transactionId - b.transactionId);
  for (const m of novos) if (!(await jaMostrado(m).catch((e) => console.error('⚠️ Movimento repetido:', e.message)))) await broadcast(aviso(m, header)).catch((e) => console.error('⚠️ Aviso de movimento:', e.message));
  if (max > visto) await salvarVisto(max);
}

function scheduleMovimentos() {
  if (!baneco.configured()) return;
  setTimeout(async () => {
    await conferir().catch((err) => console.error('⚠️ Vigia de movimentos:', err.message));
    scheduleMovimentos();
  }, POLL_MS);
}

// /extrato: mostra saldo e os movimentos de hoje na hora
async function comando(ctx) {
  if (!baneco.configured()) return ctx.sendTo(ctx.chatId, '⚠️ Conta do Banco Económico não configurada (variáveis BANECO_).');
  try {
    const { header, movs } = await baneco.queryMovements({ startDate: dia(0), endDate: dia(0) });
    const saldo = header && header.balanceAvailable != null ? `🏦 <b>Saldo:</b> ${fmt.money(header.balanceAvailable, 'BOB')}` : '🏦 Saldo indisponível';
    const teste = baneco.ENV === 'prd' ? '' : '🧪 <b>Ambiente de teste</b>\n';
    if (!movs.length) return ctx.sendTo(ctx.chatId, `${teste}${saldo}\n\nSem movimentos hoje.`);
    const linhas = movs.slice(-15).map((m) => {
      const ent = m.transactionType === 'C';
      const quem = String(m.clienteNote || m.description || '').slice(0, 30);
      return `${ent ? '💚 +' : '🔴 −'} ${fmt.money(Math.abs(Number(m.amount)), 'BOB')} · ${fmt.escapeHtml(quem)} · ${String(m.time || '').slice(0, 5)}`;
    });
    return ctx.sendTo(ctx.chatId, `${teste}📄 <b>Extrato de hoje</b>\n${saldo}\n\n${linhas.join('\n')}`);
  } catch (err) {
    console.error('⚠️ /extrato:', err.message);
    return ctx.sendTo(ctx.chatId, `❌ Não consegui consultar a conta.\n<i>${fmt.escapeHtml(String(err.message).slice(0, 200))}</i>`);
  }
}

module.exports = { aviso, conferir, comando, scheduleMovimentos };
