// conversa passo a passo: respondeu, a pergunta e a resposta somem; no fim fica so o resumo e a imagem
const abertas = new Map(); // chat -> [{ id, teclado }]
const ativa = (chat) => require('./session').current(chat); // tarde pra nao dar require circular

const guardar = (chat, novas) => abertas.set(chat, [...(abertas.get(chat) || []), ...novas]);

function apagar(ctx, ids) {
  for (const id of new Set(ids.filter(Boolean))) {
    ctx.api('deleteMessage', { chat_id: String(ctx.chatId), message_id: id }).catch((err) => console.error('⚠️ Faxina:', err.message)); // sem esperar
  }
}

const zerar = (chatId) => abertas.delete(String(chatId));

// comando novo ou /cancelar no meio: limpa o que sobrou da conversa
function limpar(ctx) {
  const velhas = abertas.get(String(ctx.chatId)) || [];
  zerar(ctx.chatId);
  apagar(ctx, velhas.map((m) => m.id));
}

// pergunta que o bot acabou de mandar (e o comando que abriu a conversa)
async function anotar(s, ctx, res, teclado) {
  if (!s || !res || !res.ok) return;
  const j = await res.clone().json().catch(() => null);
  if (j && j.result) guardar(String(ctx.chatId), [...(ctx.comandoId ? [{ id: ctx.comandoId }] : []), { id: j.result.message_id, teclado }]);
}

// roda o passo e depois apaga o que ele respondeu; se deu erro nao apaga nada
async function passo(ctx, respostaId, fn) {
  const chat = String(ctx.chatId);
  const velhas = [...(abertas.get(chat) || []), { id: respostaId }];
  abertas.delete(chat);
  const volta = () => abertas.set(chat, [...velhas, ...(abertas.get(chat) || [])]);
  let r;
  try { r = await fn(); } catch (err) { volta(); throw err; }
  const novas = abertas.get(chat) || [];
  if (!ativa(chat)) { // acabou: sai tudo
    zerar(chat);
    apagar(ctx, [...velhas, ...novas].map((m) => m.id));
  } else if (!novas.some((m) => m.teclado)) volta(); // os botoes de cima ainda valem
  else apagar(ctx, velhas.map((m) => m.id));
  return r;
}

module.exports = { anotar, passo, zerar, limpar };
