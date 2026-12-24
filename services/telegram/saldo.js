// /saldo: gowd na hora e as contas do Banco Economico pelo robo, que le a tela do app
const fmt = require('./format');
const gowd = require('../gowd.service');
const { sendTo } = require('./bot');

const ESPERA = Number(process.env.SALDO_ESPERA_MS || 90000);
const esperando = new Map(); // chat -> timer do "nao respondeu"

async function daGowd({ reply }) {
  if (!gowd.configured()) return reply('⚠️ Consulta de saldo não configurada no servidor (credenciais GOWD).');
  try { return await reply(fmt.balance(await gowd.getBalances())); } catch (err) {
    console.error('⚠️ GOWD saldo:', err.message);
    return reply('❌ Não consegui consultar o saldo da GOWD agora. Tente de novo em instantes.');
  }
}

async function doBanco({ chatId, reply }) {
  if (!process.env.ROBO_TOKEN) return null; // sem robo so mostra a gowd
  const id = String(chatId);
  if (esperando.has(id)) return reply('⏳ Já estou lendo o saldo do Banco Económico.');
  const timer = setTimeout(() => {
    esperando.delete(id);
    reply('⚠️ O robô não respondeu o saldo do Banco Económico. Pode estar pagando um pedido ou desligado. Tente de novo em instantes.').catch(() => {});
  }, ESPERA);
  timer.unref();
  esperando.set(id, timer);
  return reply('⏳ Lendo o saldo do Banco Económico... (pode levar uns 40 s)');
}

// um nao espera o outro: gowd fora do ar nao esconde o banco
const comando = (ctx) => Promise.all([daGowd(ctx), doBanco(ctx)]);

// o robo pergunta a cada volta se alguem quer o saldo
const querem = () => esperando.size > 0;

function texto(contas) {
  const linhas = contas.map((c) => `💳 ${fmt.escapeHtml(c.nome)} (final ${fmt.escapeHtml(c.final)}): <b>${fmt.escapeHtml(fmt.money(c.saldo, c.moeda))}</b>`);
  return `🏦 <b>Saldo Banco Económico</b>\n${linhas.join('\n')}`;
}

// resposta do robo: vai so pra quem pediu
async function chegou({ contas, erro }) {
  const lista = (Array.isArray(contas) ? contas : []).slice(0, 10)
    .map((c) => ({ nome: String(c.nome).slice(0, 60), final: String(c.final).slice(-4), moeda: c.moeda === 'USD' ? 'USD' : 'BOB', saldo: Number(c.saldo) }))
    .filter((c) => Number.isFinite(c.saldo));
  const t = lista.length ? texto(lista) : `❌ Não consegui ler o saldo do Banco Económico: ${fmt.escapeHtml(String(erro || 'sem resposta').slice(0, 150))}`;
  const chats = [...esperando];
  esperando.clear();
  for (const [id, timer] of chats) { clearTimeout(timer); await sendTo(id, t).catch((err) => console.error('⚠️ Saldo:', err.message)); }
  return chats.length;
}

module.exports = { comando, querem, chegou };
