// olha o cambio o tempo todo e pergunta o que fazer quando muda 5 centavos ou o sinal do lucro muda
const { api, Subscriber } = require('../bot');
const estado = require('./estado');
const { ultimas24h } = require('./historico');
const arte = require('./arte');
const t = require('./texto');
const semaforo = require('./semaforo');

const PASSO = Number(process.env.CAMBIO_AVISO_PASSO || 0.05);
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

// alguem respondeu: a pergunta vira o texto da resposta, ou some se nao tiver texto; devolve quantas tinha
async function fechar(texto) {
  const abertas = perguntas;
  perguntas = [];
  for (const p of abertas) {
    await (texto ? api('editMessageText', { ...p, text: texto, parse_mode: 'HTML' }) : api('deleteMessage', p)).catch(() => {});
  }
  return abertas.length;
}

async function perguntar(texto) {
  // ninguem respondeu a anterior: a nova fica no lugar dela
  await fechar();
  const subs = await Subscriber.findAll({ attributes: ['chat_id'], where: { aprovado: true } });
  for (const { chat_id } of subs) {
    try {
      const r = await api('sendMessage', { chat_id, text: `${texto}\n${t.PERGUNTA}`, parse_mode: 'HTML', reply_markup: SIM_NAO });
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
  // sinal do lucro avisa na hora quando muda; cambio novo comeca do zero
  const lucro = uso ? semaforo.lucroDe(uso, m.mid) : null;
  const antes = uso && ref.sinalDe === uso.em ? ref.sinal : null;
  const sinal = uso ? semaforo.sinal(lucro, antes) : null;
  const alerta = uso ? semaforo.aviso(antes, sinal, lucro) : null;
  const andou = mudou(m.mid, ref.mid);
  if (!alerta && sinal !== antes) await estado.salvarRef({ ...ref, sinal, sinalDe: uso && uso.em }); // mudou sem precisar avisar
  if (!andou && !alerta) return null;
  if (!alerta && trocaDesde && agora - trocaDesde < FONTE_MS) return null; // pode ser so uma falha rapida da corretora
  await estado.salvarRef({ ...m, sinal, sinalDe: uso && uso.em }); // antes de mandar, pra nao avisar 2x
  trocaDesde = null;
  const serie = await ultimas24h().catch((err) => {
    console.error('⚠️ Histórico do câmbio:', err.message);
    return { BOB: [], BRL: [] };
  });
  return perguntar(`${alerta ? `${alerta}\n\n` : ''}${arte.titulo(ref, m)}\n\n${t.usoTexto(uso, m)}\n${arte.detalhes(ref, m, serie, t.porque(ref, m))}`);
}

function scheduleTaxa() {
  setTimeout(async () => {
    await conferir().catch((err) => console.error('⚠️ Vigia do câmbio:', err.message));
    scheduleTaxa();
  }, OLHAR_MS);
}

module.exports = { PASSO, mudou, fechar, conferir, scheduleTaxa };
