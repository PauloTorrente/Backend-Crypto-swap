// /usuarios: quem tem acesso ao bot agora e quem pode mandar pix
const fmt = require('./format');
const { Subscriber } = require('./bot');
const { canSend } = require('./pix/orders');

const when = (d) => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Campo_Grande', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });

async function listUsers(reply) {
  const subs = await Subscriber.findAll({ order: [['createdAt', 'ASC']] });
  if (!subs.length) return reply('Ninguém cadastrado no bot.');
  const lines = subs.map((s, i) =>
    `${i + 1}. <b>${fmt.escapeHtml(s.name || '(sem nome)')}</b> · ${s.aprovado ? (canSend(s.chat_id) ? '💸 envia Pix' : '🔔 só avisos') : '⏳ aprovar no PC'}`);
  const ids = subs.map((s, i) => `${i + 1}. <code>${fmt.escapeHtml(s.chat_id)}</code> · desde ${when(s.createdAt)}`);
  // sem TELEGRAM_ADMIN_IDS qualquer cadastrado pode mandar pix
  const aviso = process.env.TELEGRAM_ADMIN_IDS
    ? ''
    : '\n\n⚠️ <b>TELEGRAM_ADMIN_IDS está vazio:</b> qualquer pessoa cadastrada pode enviar Pix. Coloque no Render só os chats que podem.';
  return reply(`👥 <b>Quem tem acesso (${subs.length})</b>\n${lines.join('\n')}${aviso}\n` +
    fmt.recolhido('Números dos chats', [...ids, 'Aprovar ou remover só no PC: npm run aprovar']));
}

module.exports = { listUsers };
