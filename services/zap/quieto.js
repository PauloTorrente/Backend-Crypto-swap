// contato que conversa com a gente na mao: o bot so entra quando ele pede cambio (/quieto no telegram)
const { DataTypes, Op } = require('sequelize');
const sequelize = require('../../config/database');
const { escapeHtml: esc } = require('../telegram/format');
const Config = sequelize.models.TelegramConfig || require('../../api/telegram/config.model')(sequelize, DataTypes);

const fim = (tel) => String(tel || '').replace(/\D/g, '').slice(-8);
const chave = (tel) => `zap_quieto:${fim(tel)}`;
const PEDIU = /\b(men[uú]|cambi(o|ar|os)|cotiza(r|ci[oó]n)?|tipo de cambio|bolivianos?|reales|reais|bob|brl|d[oó]lar|usdt)\b/i;

async function quieto(c) {
  if (fim(c && c.telefone).length < 8) return false;
  return Boolean(await Config.findByPk(chave(c.telefone)).catch(() => null));
}

// true = o bot nao responde essa mensagem
async function calar(c, m, texto) {
  if (m.botao || m.foto || PEDIU.test(texto)) return false;
  return quieto(c);
}

// /quieto -> lista ; /quieto 59170000000 Fulano Perez -> liga ; /quieto 59170000000 off -> desliga
async function comando(ctx, text) {
  await Config.sync();
  const [, tel, ...resto] = text.trim().split(/\s+/);
  if (!tel) {
    const lista = await Config.findAll({ where: { chave: { [Op.like]: 'zap_quieto:%' } } });
    const linhas = lista.map((r) => `• ${esc(JSON.parse(r.valor).nome || '')} (${r.chave.split(':')[1]})`);
    return ctx.sendTo(ctx.chatId, `🤫 <b>Bot quieto com</b>\n${linhas.join('\n') || 'Ninguém.'}\n\nO bot só responde quando a pessoa fala de câmbio (cambio, cotización, bolivianos, reales, menu...) ou toca num botão.\n\nLigar: <code>/quieto 59170000000 Fulano Perez</code>\nDesligar: <code>/quieto 59170000000 off</code>`);
  }
  if (fim(tel).length < 8) return ctx.sendTo(ctx.chatId, '❌ Use: <code>/quieto 59170000000 Fulano Perez</code>');
  if (/^off$/i.test(resto[0] || '')) {
    await Config.destroy({ where: { chave: chave(tel) } });
    return ctx.sendTo(ctx.chatId, `🔔 Bot volta a responder tudo do ${fim(tel)}.`);
  }
  const nome = resto.join(' ').slice(0, 40);
  await Config.upsert({ chave: chave(tel), valor: JSON.stringify({ nome }), por: ctx.name });
  return ctx.sendTo(ctx.chatId, `🤫 Bot quieto com ${esc(nome || fim(tel))}: só entra quando ele pedir câmbio.`);
}

module.exports = { quieto, calar, comando };
