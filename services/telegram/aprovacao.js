// aprovacao de acesso ao bot: o PC do admin assina, aqui so tem a chave publica (TELEGRAM_APPROVAL_PUBKEY)
const crypto = require('crypto');
const fmt = require('./format');
const { Subscriber, ensureSubscribers, sendTo, broadcast } = require('./bot');

const MAX_AGE_MS = 5 * 60000; // pedido assinado vale 5 min
const usadas = new Map(); // assinatura -> quando, pra nao reaproveitar

let pubKey = null;
function publicKey() {
  if (pubKey) return pubKey;
  const b64 = (process.env.TELEGRAM_APPROVAL_PUBKEY || '').trim();
  if (!b64) return null;
  pubKey = crypto.createPublicKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'spki' });
  return pubKey;
}

// mesma mensagem que o PC assina
const mensagem = ({ acao, alvos, ts }) => `donjuan-aprovacao|${acao}|${(alvos || []).join(',')}|${ts}`;

function confere(body) {
  const key = publicKey();
  if (!key) return 'TELEGRAM_APPROVAL_PUBKEY não configurada no servidor';
  const ts = Number(body.ts);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > MAX_AGE_MS) return 'pedido vencido (confira o relógio do PC)';
  const sig = Buffer.from(String(body.assinatura || ''), 'base64');
  const chave = sig.toString('base64'); // normaliza, senao a mesma assinatura escrita diferente passaria de novo
  if (usadas.has(chave)) return 'pedido repetido';
  let ok = false;
  try { ok = crypto.verify(null, Buffer.from(mensagem(body)), key, sig); } catch { ok = false; }
  if (!ok) return 'assinatura inválida';
  usadas.set(chave, Date.now());
  for (const [s, t] of usadas) if (Date.now() - t > MAX_AGE_MS) usadas.delete(s);
  return null;
}

const resumo = (s) => ({
  chat_id: s.chat_id, name: s.name, username: s.username, aprovado: s.aprovado,
  desde: s.createdAt, aprovado_em: s.aprovado_em,
});

async function aprovar(ids) {
  const feitos = [];
  for (const id of ids) {
    const s = await Subscriber.findByPk(id);
    if (!s) continue;
    if (!s.aprovado) {
      await s.update({ aprovado: true, aprovado_em: new Date() });
      await sendTo(id, '✅ <b>Acesso aprovado.</b> Você já pode usar o bot.');
    }
    feitos.push(id);
  }
  if (feitos.length) await broadcast(`🔐 Acesso aprovado no PC do administrador: ${feitos.map((id) => `<code>${fmt.escapeHtml(id)}</code>`).join(', ')}`);
  return feitos;
}

async function revogar(ids) {
  const feitos = [];
  for (const id of ids) {
    const n = await Subscriber.destroy({ where: { chat_id: id } });
    if (n) {
      feitos.push(id);
      await sendTo(id, '⛔ Seu acesso ao bot foi removido.');
    }
  }
  return feitos;
}

// chamado pela rota POST /api/telegram/aprovacao
async function handleAprovacao(body = {}) {
  const erro = confere(body);
  if (erro) return { status: 401, json: { erro } };
  await ensureSubscribers();
  const alvos = (body.alvos || []).map(String);
  if (body.acao === 'listar') {
    const subs = await Subscriber.findAll({ order: [['createdAt', 'ASC']] });
    return { status: 200, json: { usuarios: subs.map(resumo) } };
  }
  if (body.acao === 'aprovar') return { status: 200, json: { aprovados: await aprovar(alvos) } };
  if (body.acao === 'revogar') return { status: 200, json: { removidos: await revogar(alvos) } };
  return { status: 400, json: { erro: 'ação desconhecida' } };
}

module.exports = { handleAprovacao, mensagem };
