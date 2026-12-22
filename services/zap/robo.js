// robo do PC ligado no celular com o app do Banco Economico: paga os bolivianos dos pedidos BRL->BOB
const pedidos = require('./pedidos');
const { Pedido, ensure } = require('./contatos');
const bot = require('../telegram/bot');

const MAX = () => Number(process.env.ROBO_AUTO_MAX || 7000); // acima disso so com o botao no telegram
const tag = (p) => `WhatsApp #${p.id}`;

// so pedido com foto do QR do cliente; acima do teto precisa do ok de alguem
const serve = (p) => p.recebe === 'BRL' && p.destino && p.destino.foto && !p.destino.robo_falhou &&
  (Number(p.bob) <= MAX() || p.destino.robo_ok);

async function proximo() {
  await ensure();
  const lista = await Pedido.findAll({ where: { recebe: 'BRL', status: 'RECEBIDO' }, order: [['id', 'ASC']] });
  const p = lista.find(serve);
  return p ? { id: p.id, bob: Number(p.bob), qr: p.destino.foto, nota: `DonJuan ${p.id}` } : null;
}

// trava o pedido pro robo, assim o botao manual e um segundo robo nao pegam junto
async function pegar(id) {
  const p = await Pedido.findByPk(Number(id));
  if (!p || !serve(p)) return false;
  const ok = await pedidos.mover(p, 'RECEBIDO', 'PAGANDO', { por: 'Robô Baneco' });
  if (ok) await require('../telegram/zap').cartao(p);
  return ok;
}

// pagou: fecha o pedido, registra o cambio e manda o comprovante do banco pro cliente
async function pago(id, { transacao, autorizacao, beneficiario, png }) {
  const p = await Pedido.findByPk(Number(id));
  if (!p || p.status !== 'PAGANDO') return false;
  const foto = png ? Buffer.from(png, 'base64') : null;
  const extra = `Trx ${transacao || '?'} · Aut ${autorizacao || '?'}${beneficiario ? ` · ${beneficiario}` : ''}`;
  if (foto) await bot.broadcastPhoto(foto, `🤖 <b>Robô pagou Bs ${Number(p.bob).toFixed(2)}</b> · ${tag(p)}\n${extra}`, `baneco-${p.id}.png`);
  else await bot.broadcast(`🤖 <b>Robô pagou Bs ${Number(p.bob).toFixed(2)}</b> · ${tag(p)}\n${extra}`);
  if (foto) await require('./comprovante').doPedido(p, foto, 'bancoBob').catch((err) => console.error('⚠️ Comprovante do banco:', err.message));
  await require('../telegram/zap').enviado({ name: `Robô Baneco (${transacao || 'sem trx'})` }, p);
  return true;
}

// incerto = pode ter pago (caiu depois de confirmar): nao devolve pra fila, alguem confere no extrato
async function falhou(id, { motivo, incerto }) {
  const p = await Pedido.findByPk(Number(id));
  if (!p || p.status !== 'PAGANDO') return false;
  const m = String(motivo || 'erro').slice(0, 200);
  if (incerto) {
    await p.update({ motivo: `robô: ${m}` });
    await bot.broadcast(`🚨 <b>Robô não sabe se pagou</b> · ${tag(p)} · Bs ${Number(p.bob).toFixed(2)}\n${m}\nConfira os movimentos da DON JUAN no app. Se saiu, toque em "Já enviei os bolivianos".`);
    return require('../telegram/zap').cartao(p);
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
  await bot.broadcast(`🤖 <b>Robô do Banco Económico</b>\n${t}`);
  return true;
}

// botao do telegram: libera acima do teto ou tenta de novo depois de falhar
async function liberar(p, por) {
  await p.update({ destino: { ...p.destino, robo_ok: true, robo_falhou: false }, motivo: null });
  return bot.broadcast(`🤖 ${tag(p)} liberado para o robô por ${por} (Bs ${Number(p.bob).toFixed(2)}).`);
}

module.exports = { MAX, serve, proximo, pegar, pago, falhou, alerta, liberar };
