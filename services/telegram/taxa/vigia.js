// olha o cambio o tempo todo e pergunta o que fazer quando muda 5 centavos ou o lucro cai abaixo do minimo
const { api, Subscriber } = require('../bot');
const estado = require('./estado');
const { ultimas24h } = require('./historico');
const arte = require('./arte');
const t = require('./texto');

const PASSO = Number(process.env.CAMBIO_AVISO_PASSO || 0.05);
const LUCRO_MIN = () => Number(process.env.CAMBIO_LUCRO_MIN || 0.025); // alvo e 0,035 bob por real
// o pior lado do cambio em uso contra o meio do mercado
const lucroDe = (uso, mid) => Math.min(uso.BOB_BRL - mid, mid - uso.BRL_BOB);
const OLHAR_MS = 15000;
const FONTE_MS = 90000; // corretora que caiu precisa ficar fora esse tempo pra valer

let perguntas = []; // mensagens com botao abertas, pra fechar todas quando alguem responder
let trocaDesde = null;

const mudou = (a, b, passo = PASSO) => Math.abs(a - b) >= passo - 1e-9;
const nomes = (f) => ['BOB', 'BRL'].map((m) => f[m].fontes.map((x) => x.exchange).sort().join()).join('|');

const SIM_NAO = {
  inline_keyboard: [
    [{ text: '✅ Sim', callback_data: 'tx:sim' }, { text: '❌ Não', callback_data: 'tx:nao' }],
    [{ text: '📋 Ver anúncios', callback_data: 'tx:ads' }],
  ],
};

// tira os botoes mas deixa o relatorio no chat
async function fechar() {
  const abertas = perguntas;
  perguntas = [];
  for (const p of abertas) await api('editMessageReplyMarkup', { ...p, reply_markup: { inline_keyboard: [] } }).catch(() => {});
}

async function perguntar(texto) {
  await fechar();
  const subs = await Subscriber.findAll({ attributes: ['chat_id'], where: { aprovado: true } });
  for (const { chat_id } of subs) {
    try {
      const r = await api('sendMessage', { chat_id, text: `${texto}\n\n${t.PERGUNTA}`, parse_mode: 'HTML', reply_markup: SIM_NAO });
      const j = await r.json().catch(() => ({}));
      if (j.result) perguntas.push({ chat_id, message_id: j.result.message_id });
    } catch (err) { console.error('⚠️ Aviso de câmbio:', err.message); }
  }
}

async function conferir(agora = Date.now()) {
  const [m, ref, uso] = [await estado.mercado(), await estado.ultimaRef(), await estado.emUso()];
  if (!ref) { // primeira vez: pergunta como comecar
    await estado.salvarRef(m);
    return perguntar(`💱 <b>Vou avisar a cada ${t.n(PASSO, 2)} de mudança no câmbio.</b>\n\n${t.situacao(m, uso)}`);
  }
  if (nomes(ref) === nomes(m)) trocaDesde = null;
  else if (!trocaDesde) trocaDesde = agora;
  // lucro baixo avisa na hora, 1 vez ate o lucro voltar ou mudarem o cambio
  const lucro = uso ? lucroDe(uso, m.mid) : null;
  const baixo = lucro !== null && lucro < LUCRO_MIN();
  const marca = baixo ? `${uso.em}:${lucro < 0 ? 'prejuizo' : 'baixo'}` : null; // virar prejuizo avisa de novo
  const perdendo = baixo && ref.prejuizoDe !== marca;
  const andou = mudou(m.mid, ref.mid);
  if (!baixo && ref.prejuizoDe) await estado.salvarRef({ ...ref, prejuizoDe: null }); // voltou ao normal, pode avisar de novo
  if (!andou && !perdendo) return null;
  if (!perdendo && trocaDesde && agora - trocaDesde < FONTE_MS) return null; // pode ser so uma falha rapida da corretora
  await estado.salvarRef({ ...m, prejuizoDe: marca }); // antes de mandar, pra nao avisar 2x
  trocaDesde = null;
  const serie = await ultimas24h().catch((err) => {
    console.error('⚠️ Histórico do câmbio:', err.message);
    return { BOB: [], BRL: [] };
  });
  const alerta = !perdendo ? '' : lucro < 0 ? '🚨 <b>O câmbio em uso começou a dar prejuízo</b>\n\n'
    : `🚨 <b>Lucro caiu para ${t.n(lucro, 3)} por real</b> (alvo 0,035). O automático parou de pagar sozinho.\n\n`;
  return perguntar(`${alerta}${arte.relatorio(ref, m, serie)}\n${t.situacao(m, uso)}${t.porque(ref, m)}`);
}

function scheduleTaxa() {
  setTimeout(async () => {
    await conferir().catch((err) => console.error('⚠️ Vigia do câmbio:', err.message));
    scheduleTaxa();
  }, OLHAR_MS);
}

module.exports = { PASSO, mudou, fechar, conferir, scheduleTaxa };
