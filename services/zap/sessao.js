// em que passo cada cliente esta (na memoria, se reiniciar o bot pergunta de novo)
const TTL_MS = 30 * 60000;
const conversas = new Map(); // contato -> { passo, recebe, cotacao, at }

const guardar = (c, s) => conversas.set(c.id, { ...s, at: Date.now() });
function atual(c) {
  const s = conversas.get(c.id);
  if (s && Date.now() - s.at > TTL_MS) conversas.delete(c.id);
  return conversas.get(c.id) || {};
}
const limpar = (c) => conversas.delete(c.id);

module.exports = { guardar, atual, limpar };
