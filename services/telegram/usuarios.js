// /usuarios: quem tem acesso ao bot agora e quem pode mandar pix
const fmt = require('./format');
const { Subscriber } = require('./bot');
const { canSend } = require('./pix/orders');

const when = (d) => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Campo_Grande', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });

async function listUsers(reply) {
  const subs = await Subscriber.findAll({ order: [['createdAt', 'ASC']] });
  if (!subs.length) return reply('Ninguém cadastrado no bot.');
  const lines = subs.map((s, i) =>
    `${i + 1}. <b>${fmt.escapeHtml(s.name || '(sem nome)')}</b> · <code>${fmt.escapeHtml(s.chat_id)}</code>\n` +
    `    desde ${when(s.createdAt)} · ` +
    (s.aprovado ? (canSend(s.chat_id) ? '✅ aprovado · 💸 pode enviar Pix' : '✅ aprovado · só notificações') : '⏳ pendente (aprovar no PC)'));
  // sem TELEGRAM_ADMIN_IDS qualquer cadastrado pode mandar pix
  const aviso = process.env.TELEGRAM_ADMIN_IDS
    ? ''
    : '\n\n⚠️ <b>TELEGRAM_ADMIN_IDS está vazio:</b> qualquer pessoa cadastrada pode enviar Pix. Coloque no Render só os chats que podem.';
  return reply(`👥 <b>Contas com acesso ao bot (${subs.length})</b>\n\n${lines.join('\n')}${aviso}\n\n` +
    '<i>Aprovar ou remover só pelo PC do administrador: npm run aprovar</i>');
}

module.exports = { listUsers };
