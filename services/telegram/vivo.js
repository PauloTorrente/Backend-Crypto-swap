// cartao vivo: um aviso por assunto, que vai sendo editado em vez de virar mensagem nova
const crypto = require('crypto');
const { DataTypes } = require('sequelize');
const sequelize = require('../../config/database');
const bot = require('./bot');

const Config = sequelize.models.TelegramConfig || require('../../api/telegram/config.model')(sequelize, DataTypes);
const nomeDe = (chave) => `cartao:${chave}`.slice(0, 250);

// uma coisa por vez em cada assunto, senao o texto velho podia chegar por ultimo
const filas = new Map();
function emFila(chave, fn) {
  const p = (filas.get(chave) || Promise.resolve()).catch(() => {}).then(fn);
  filas.set(chave, p);
  const tira = () => { if (filas.get(chave) === p) filas.delete(chave); };
  p.then(tira, tira);
  return p;
}

let pronto = null;
const ensure = () => { pronto = pronto || Config.sync().catch((err) => { pronto = null; throw err; }); return pronto; };

// { msgs: { chat: message_id }, marca }; sem banco o aviso sai como mensagem nova
async function ler(chave) {
  try {
    await ensure();
    const r = await Config.findByPk(nomeDe(chave));
    return r && r.valor ? JSON.parse(r.valor) : { msgs: {} };
  } catch (err) { console.error('⚠️ Cartão vivo:', err.message); return { msgs: {} }; }
}
const gravar = (chave, valor) => Config.upsert({ chave: nomeDe(chave), valor: JSON.stringify(valor), por: 'bot' })
  .catch((err) => console.error('⚠️ Cartão vivo:', err.message));

async function editar(chatId, id, texto, teclado) {
  const res = await bot.api('editMessageText', {
    chat_id: chatId, message_id: id, text: texto, parse_mode: 'HTML', disable_web_page_preview: true, ...(teclado && { reply_markup: teclado }),
  });
  return res.ok;
}

// novo = precisa de alguem: manda la embaixo (apita) e apaga o velho. exceto = chat que ja tem o proprio cartao
async function trocar(chave, texto, teclado, { novo = false, exceto } = {}) {
  if (!bot.enabled()) return;
  const { msgs, marca } = await ler(chave);
  const nova = crypto.createHash('sha1').update(texto + JSON.stringify(teclado || '')).digest('hex');
  if (marca === nova) return; // aviso repetido
  let tudo = true;
  await bot.paraTodos('cartão', async (chatId) => {
    const velha = msgs[chatId];
    if (!velha && exceto && String(exceto) === String(chatId)) return;
    if (velha && !novo && (await editar(chatId, velha, texto, teclado))) return;
    const res = await bot.sendTo(chatId, texto, teclado);
    if (!res.ok) { tudo = false; await bot.saiu(chatId, res); return; }
    msgs[chatId] = (await res.json()).result.message_id;
    if (velha) await bot.api('deleteMessage', { chat_id: chatId, message_id: velha });
  });
  await gravar(chave, { msgs, marca: tudo ? nova : null });
}

const mostrar = (chave, texto, teclado, op) => emFila(chave, () => trocar(chave, texto, teclado, op));
const mensagens = async (chave) => (await ler(chave)).msgs;

module.exports = { mostrar, mensagens, emFila };
