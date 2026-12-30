// entrada do webhook do whatsapp e o relogio dos pedidos
const zap = require('./api');
const t = require('./textos');
const contatos = require('./contatos');
const pedidos = require('./pedidos');
const conversa = require('./conversa');
const { PixOrder } = require('../telegram/pix');
const { acompanhar, fechando } = require('../andamento');
const avisos = () => require('../telegram/zap'); // tarde pra nao dar require circular

const VELHA_MS = 15 * 60000; // a meta reenvia mensagem antiga, essas a gente ignora
const vistas = new Set();
const filas = new Map(); // uma mensagem por vez pra cada cliente

function repetida(id) {
  if (!id || vistas.has(id)) return true;
  vistas.add(id);
  if (vistas.size > 2000) vistas.delete(vistas.values().next().value);
  return false;
}

function emFila(chave, fn) {
  const p = acompanhar((filas.get(chave) || Promise.resolve()).then(fn)).catch((err) => console.error('⚠️ WhatsApp:', err.message));
  filas.set(chave, p);
  p.finally(() => { if (filas.get(chave) === p) filas.delete(chave); });
}

async function mensagem(m, perfil) {
  if (repetida(m.id) || Date.now() - Number(m.timestamp) * 1000 > VELHA_MS) return;
  if (!zap.liberado(m.from)) {
    console.log('ℹ️ WhatsApp: número fora do WHATSAPP_LIBERADOS, ignorado');
    return;
  }
  const { c, novo } = await contatos.achar({ telefone: m.from, user_id: m.from_user_id, perfil });
  if (novo) await avisos().numeroNovo(c);
  if (['reaction', 'system', 'unsupported'].includes(m.type)) return; // curtida nao e pergunta
  const botao = m.interactive && m.interactive.button_reply && m.interactive.button_reply.id;
  try {
    await conversa.receber(c, { botao, texto: m.text && m.text.body, foto: m.image && m.image.id, arquivo: m.type === 'document', outro: !['text', 'image', 'interactive', undefined].includes(m.type) });
  } catch (err) {
    console.error('⚠️ WhatsApp conversa:', err.message);
    await avisos().erro(c, err.message);
    await zap.texto(c, t.de(c).erro).catch(() => {});
  }
}

// alguem da equipe respondeu pelo celular: o bot fica quieto 30 min, cada resposta renova
async function eco(m) {
  if (repetida(m.id) || !zap.liberado(m.to)) return; // com quem o bot nao fala nao precisa pausar
  const passou = (Date.now() / 1000 - (Number(m.timestamp) || Date.now() / 1000)) / 3600; // aviso atrasado conta da hora da resposta
  const r = passou < 0.5 && (await contatos.achar({ telefone: m.to, user_id: m.to_user_id }));
  if (!r) return;
  const atrasado = passou > 1 / 30; // mais de 2 min: ja pode ter pausa mais nova, entao nunca encurta
  const resta = atrasado && r.c.pausa_ate ? (new Date(r.c.pausa_ate) - Date.now()) / 3600000 : 0;
  await contatos.pausar(r.c, Math.max(resta, 0.5 - Math.max(0, passou)));
}

// contato salvo ou editado na nossa agenda
async function agenda(x) {
  const k = x.contact || {};
  if (x.type !== 'contact' || x.action !== 'add' || !k.full_name) return;
  const r = await contatos.daAgenda({ telefone: k.phone_number, user_id: k.user_id, nome: k.full_name });
  if (r && zap.liberado(k.phone_number)) await avisos().duvida(r.c, r.duvida);
}

function receberWebhook(body) {
  for (const e of body.entry || []) {
    for (const { field, value: v = {} } of e.changes || []) {
      if (v.metadata && v.metadata.phone_number_id && v.metadata.phone_number_id !== process.env.WHATSAPP_PHONE_ID) continue;
      if (field === 'messages') {
        for (const m of v.messages || []) {
          const k = (v.contacts || []).find((x) => (m.from_user_id && x.user_id === m.from_user_id) || (m.from && x.wa_id === m.from)) || {};
          emFila(m.from_user_id || m.from, () => mensagem(m, k.profile && k.profile.name));
        }
      }
      if (field === 'smb_message_echoes') for (const m of v.message_echoes || []) emFila(m.to_user_id || m.to, () => eco(m));
      if (field === 'smb_app_state_sync') for (const x of v.state_sync || []) emFila('agenda', () => agenda(x));
    }
  }
}

// pix pode ter caido sem ninguem marcar, entao nao cancela: avisa o cliente e pergunta pra equipe 1 vez
async function prazoPix(p) {
  if (p.motivo) return null; // ja perguntou
  const motivo = `passou de ${pedidos.MINUTOS} min sem pagamento marcado. O Pix caiu? Se não caiu, cancele. Se caiu depois do prazo, confira o câmbio antes`;
  if (!(await pedidos.mover(p, 'PAGAR', 'PAGAR', { motivo }))) return null;
  await pedidos.dizer(p, (c, l) => zap.texto(c, l.prazoPix(p.id)));
  return avisos().cartao(p);
}

async function conferirPedido(p) {
  if (p.status === 'RECEBIDO') {
    const o = p.pix_order_id && (await PixOrder.findByPk(p.pix_order_id));
    return o && o.status === 'SENT' ? pedidos.concluir(p, o.requested_by) : require('./parados').conferir(p, o);
  }
  if (p.cobro_id && (await pedidos.conferirCobro(p))) return null;
  const desde = new Date((p.status === 'PAGAR' && p.pix_em) || p.createdAt).getTime();
  const venceu = Date.now() - desde > pedidos.MINUTOS * 60000;
  if (!venceu) return null;
  return p.status === 'PAGAR' && p.recebe === 'BRL' ? prazoPix(p) : pedidos.encerrar(p, 'EXPIRADO', 'tempo');
}

// QR pago, pix enviado e pedido vencido
async function conferir() {
  await contatos.ensure();
  const lista = await pedidos.Pedido.findAll({ where: { status: ['DESTINO', 'PAGAR', 'RECEBIDO'] }, order: [['id', 'ASC']] });
  await require('./robo').vigiar().catch((err) => console.error('⚠️ Vigia do robô:', err.message));
  for (const p of lista) await conferirPedido(p).catch((err) => console.error(`⚠️ Pedido WhatsApp ${p.id}:`, err.message));
}

function scheduleZap() {
  if (!zap.configured()) return;
  setTimeout(async () => {
    if (fechando()) return; // o servidor novo ja cuida
    await conferir().catch((err) => console.error('⚠️ Pedidos WhatsApp:', err.message));
    scheduleZap();
  }, 15000);
}

module.exports = { receberWebhook, conferir, scheduleZap, filas };
