// bot pausado e o cliente respondeu o cambio (chave, QR, conta, "si"): ninguem ia processar, entao avisa a equipe
const { Pedido } = require('./contatos');
const pedidos = require('./pedidos');
const credito = require('./credito');
const escrito = require('./escrito');
const { atual } = require('./sessao');
const pix = require('../telegram/pix');
const avisos = () => require('../telegram/zap'); // tarde pra nao dar require circular

// QR, chave ou numero de conta; "hola" e "gracias" nao contam
const temDestino = (m, texto) => Boolean(m.foto || m.arquivo || /^000201/.test(texto) || /\d{6,}/.test(texto.replace(/[\s.-]/g, '')) || pix.acharChaves(texto).length);

async function respondeu(c, m, texto) {
  const p = await pedidos.aberto(c);
  const botao = escrito.botao(texto, atual(c), p);
  if (botao && !['humano', 'menu'].includes(botao)) return { p };
  if (p && p.status === 'DESTINO') return temDestino(m, texto) ? { p } : null;
  if (p && !(p.destino && p.destino.credito)) return null;
  return temDestino(m, texto) && (await credito.saldoDe(c)) ? { p: null } : null; // com credito manda a chave sem abrir pedido
}

// um aviso por pausa: o cartao com o mesmo texto nao repete
const chave = async (c) => `pausa:${c.id}:${(await Pedido.max('id', { where: { contato_id: c.id } })) || 0}`;

// erro aqui nao pode virar mensagem pro cliente, a equipe ta falando com ele
async function perdida(c, m, texto) {
  try {
    const r = await respondeu(c, m, texto);
    if (r) await avisos().respondeuPausado(c, r.p, await chave(c));
  } catch (err) { console.error('⚠️ Aviso da pausa:', err.message); }
  return null;
}

// o bot voltou: o aviso velho muda, e uma pausa nova pode avisar de novo
async function voltou(c) {
  try { await avisos().voltouPausado(c, await chave(c)); } catch (err) { console.error('⚠️ Aviso da pausa:', err.message); }
}

module.exports = { perdida, voltou };
