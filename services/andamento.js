// tarefas que nao podem morrer no meio (pix saindo): o servidor espera elas antes de desligar
const ativos = new Set();
let parando = false;

function acompanhar(promessa) {
  const tira = () => ativos.delete(promessa);
  ativos.add(promessa);
  promessa.then(tira, tira);
  return promessa;
}

const fechando = () => parando;

// devolve quantas ficaram sem terminar
async function terminar(ms) {
  parando = true;
  const ate = Date.now() + ms;
  while (ativos.size && Date.now() < ate) await new Promise((r) => setTimeout(r, 100));
  return ativos.size;
}

module.exports = { acompanhar, fechando, terminar };
