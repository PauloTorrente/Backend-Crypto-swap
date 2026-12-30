// robo do PC ligado no celular com o app do Banco Economico: paga os bolivianos dos pedidos BRL->BOB
const pedidos = require('./pedidos');
const { Pedido, ensure } = require('./contatos');
const bot = require('../telegram/bot');
const faixa = require('./faixa');
const { escapeHtml: esc } = require('../telegram/format');

const tag = (p) => `WhatsApp #${p.id}`;

// so pedido com foto do QR e liberado: sozinho ate 200 usdt (pedidos.recebido) ou pelo botao com authenticator
const serve = (p) => p.recebe === 'BRL' && p.destino && p.destino.foto && !p.destino.robo_falhou && Boolean(p.destino.robo_ok);

// hora da ultima consulta do robo e do ultimo /pagarbob aberto
let visto = Date.now();
let aberto = 0;
const MIN = 60000;
const vaiPagar = () => { aberto = Date.now(); };

// true = deve ter pagamento logo, o robo ja vai entrando no banco
async function preparar() {
  if (Date.now() - aberto < 3 * MIN) return true;
  await ensure();
  const lista = await Pedido.findAll({ where: { recebe: 'BRL', status: 'PAGAR' } });
  return lista.some((p) => p.destino && p.destino.foto && Date.now() - new Date(p.pix_em || p.createdAt) < 10 * MIN);
}

// robo sumiu com pedido esperando, ou parou no meio de um pagamento
async function vigiar() {
  const lista = await Pedido.findAll({ where: { recebe: 'BRL', status: ['RECEBIDO', 'PAGANDO'] } });
  const fila = lista.filter((p) => p.status === 'RECEBIDO' && serve(p)).map((p) => `#${p.id}`);
  if (fila.length && Date.now() - visto > 5 * MIN) await alerta(`O robô está FORA DO AR e tem pedido esperando: ${fila.join(', ')}. Veja se o PC está ligado, com internet e com a janela do robô aberta.`);
  for (const p of lista.filter((x) => x.status === 'PAGANDO' && x.por === 'Robô Baneco' && !x.motivo && Date.now() - new Date(x.updatedAt) > 10 * MIN)) {
    await alerta(`O pedido #${p.id} (Bs ${Number(p.bob).toFixed(2)}) parou no meio do pagamento. Confira o extrato ANTES de pagar de novo.`);
  }
}

// o cambio andou depois do pix cair: antes ficava parado sem ninguem saber, agora vai pra equipe com o botao
async function semLucro(p) {
  const campos = { destino: { ...p.destino, robo_ok: false }, motivo: 'sinal vermelho: o lucro caiu antes do robô pagar' };
  if (await pedidos.mover(p, 'RECEBIDO', 'RECEBIDO', campos)) await require('../telegram/zap').cartao(p);
}

async function proximo() {
  visto = Date.now();
  await ensure();
  const lista = await Pedido.findAll({ where: { recebe: 'BRL', status: 'RECEBIDO' }, order: [['id', 'ASC']] });
  let p = null;
  for (const x of lista.filter(serve)) { // liberado sozinho ('auto') para no sinal vermelho; com authenticator paga igual
    if (x.destino.robo_ok !== 'auto') { p = x; break; }
    const lucro = await faixa.lucro(x).catch(() => null); // sem cotacao agora: olha de novo na proxima volta
    if (lucro === null) continue;
    if (lucro >= faixa.LUCRO_MIN() - 1e-6) { p = x; break; }
    await semLucro(x).catch((err) => console.error(`⚠️ Robô #${x.id}:`, err.message));
  }
  return p ? { id: p.id, bob: Number(p.bob), qr: p.destino.foto, nota: `DonJuan ${p.id}` } : null;
}

// trava o pedido pro robo, assim o botao manual e um segundo robo nao pegam junto
async function pegar(id, { chave } = {}) {
  const p = await Pedido.findByPk(Number(id));
  if (!p || !serve(p)) return false;
  if (chave && p.status === 'PAGANDO' && p.destino.pego === chave) return true; // a resposta se perdeu na internet e o robo perguntou de novo
  const ok = await pedidos.mover(p, 'RECEBIDO', 'PAGANDO', { por: 'Robô Baneco', motivo: null, destino: { ...p.destino, pego: chave || null } });
  if (ok) require('../telegram/zap').cartao(p).catch((err) => console.error(`⚠️ Cartão #${p.id}:`, err.message)); // o robo nao espera o telegram
  return ok;
}

// pagou: fecha o pedido, registra o cambio e manda o comprovante do banco pro cliente
const registrando = new Set(); // o robo repete o aviso se demorar
async function pago(id, dados) {
  if (registrando.has(String(id))) return true;
  registrando.add(String(id));
  try { return await registrar(id, dados); } finally { registrando.delete(String(id)); }
}

async function registrar(id, { transacao, autorizacao, beneficiario, png }) {
  const p = await Pedido.findByPk(Number(id));
  if (!p || p.status !== 'PAGANDO') return false;
  const foto = png ? Buffer.from(png, 'base64') : null;
  const extra = `Trx ${transacao || '?'} · Aut ${autorizacao || '?'}${beneficiario ? ` · ${beneficiario}` : ''}`;
  if (!foto) await bot.broadcast(`🤖 <b>Robô pagou Bs ${Number(p.bob).toFixed(2)}</b> · ${tag(p)}\n${esc(extra)}`);
  const fotos = foto ? [{ png: foto, nome: `baneco-${p.id}.png` }] : [];
  await require('../telegram/zap').enviado({ name: `Robô Baneco (${transacao || 'sem trx'})`, fotos, extra: foto && extra }, p);
  return true;
}

// incerto = pode ter pago (caiu depois de confirmar): nao devolve pra fila, alguem confere no extrato
async function falhou(id, { motivo, incerto }) {
  const p = await Pedido.findByPk(Number(id));
  if (!p || p.status !== 'PAGANDO') return false;
  const m = String(motivo || 'erro').slice(0, 200);
  if (incerto) {
    await p.update({ motivo: `robô: ${m}` });
    return require('../telegram/zap').cartao(p, { alerta: 'O robô não sabe se pagou. Confira os movimentos da DON JUAN no app. Se saiu, toque em "Já enviei os bolivianos".' });
  }
  await pedidos.mover(p, 'PAGANDO', 'RECEBIDO', { motivo: `robô não pagou: ${m}`, destino: { ...p.destino, robo_falhou: true } });
  return require('../telegram/zap').cartao(p);
}

// avisos do robo (deslogou, sem saldo); repete no maximo a cada 10 min
const ultimo = new Map();
async function alerta(texto) {
  const t = String(texto || '').slice(0, 300);
  if (Date.now() - (ultimo.get(t) || 0) < 10 * 60000) return false;
  ultimo.set(t, Date.now());
  // repetiu: troca o aviso velho pelo novo, em vez de empilhar
  const hora = new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/La_Paz', hour: '2-digit', minute: '2-digit' });
  await require('../telegram/vivo').mostrar(`robo:${t}`, `🤖 <b>Robô do Banco Económico</b>\n${esc(t)}\n<i>${hora} (Bolívia)</i>`, undefined, { novo: true });
  return true;
}

// botao do telegram (ja passou pelo authenticator): libera acima de 200 usdt ou tenta de novo depois de falhar
async function liberar(p, por) {
  await p.update({ destino: { ...p.destino, robo_ok: true, robo_falhou: false }, motivo: null, por });
  return require('../telegram/zap').cartao(p); // o mesmo cartao passa pra "na fila do robô"
}

module.exports = { vaiPagar, preparar, vigiar, serve, proximo, pegar, pago, falhou, alerta, liberar };
