// modo noturno: as 21h o bot pergunta se ativa (max 5 mil por pix), as 7h pergunta se desativa
const { DataTypes } = require('sequelize');
const sequelize = require('../../config/database');
const fmt = require('./format');
const { api, broadcast, Subscriber } = require('./bot');

const Config = require('../../api/telegram/config.model')(sequelize, DataTypes);

const NIGHT_MAX = Number(process.env.PIX_NIGHT_MAX || 5000);
const ASK_ON = process.env.PIX_NIGHT_ASK_ON || '21:00';
const ASK_OFF = process.env.PIX_NIGHT_ASK_OFF || '07:00';
const TZ_OFFSET_MS = 4 * 3600000; // campo grande e utc-4

let ligado = false;
let carregado = null;
let perguntas = []; // mensagens com botao abertas, pra editar todas quando alguem responder

const ativo = () => ligado;

// so ativa da hora da pergunta (21h) ate as 7h, e so desativa das 7h ate as 21h
const minutos = (hhmm) => hhmm.split(':').map(Number).reduce((h, m) => h * 60 + m);
const agoraMin = (now = Date.now()) => Math.floor(((now - TZ_OFFSET_MS) % 86400000) / 60000);
const ehNoite = (now) => { const m = agoraMin(now); return m >= minutos(ASK_ON) || m < minutos(ASK_OFF); };
const foraDoHorario = (on) =>
  on ? `⏰ O modo noturno só pode ser ativado a partir das ${ASK_ON}.` : `⏰ O modo noturno só pode ser desativado a partir das ${ASK_OFF}.`;

function carregar() {
  if (!carregado) {
    carregado = Config.sync()
      .then(() => Config.findByPk('modo_noturno'))
      .then((c) => { ligado = Boolean(c && c.valor === 'on'); })
      .catch((err) => { carregado = null; console.error('⚠️ Modo noturno: erro ao carregar:', err.message); });
  }
  return carregado;
}

async function mudar(on, por) {
  await carregar();
  await Config.upsert({ chave: 'modo_noturno', valor: on ? 'on' : 'off', por });
  ligado = on;
  console.log(`🌙 Modo noturno ${on ? 'ATIVADO' : 'DESATIVADO'} por ${por}`);
}

const status = () =>
  ligado
    ? `🌙 Modo noturno <b>ATIVO</b>: máximo de <b>${fmt.escapeHtml(fmt.money(NIGHT_MAX))}</b> por Pix.`
    : '☀️ Modo noturno <b>desativado</b>: limite normal por Pix.';

const botoes = () => ({
  inline_keyboard: [ligado
    ? [{ text: '☀️ Desativar', callback_data: 'nt:off' }, { text: '🌙 Manter', callback_data: 'nt:no' }]
    : [{ text: '🌙 Ativar', callback_data: 'nt:on' }, { text: 'Agora não', callback_data: 'nt:no' }]],
});

// manda a pergunta com botoes pra todo mundo aprovado
async function perguntar(texto) {
  const subs = await Subscriber.findAll({ attributes: ['chat_id'], where: { aprovado: true } });
  perguntas = [];
  for (const { chat_id } of subs) {
    const r = await api('sendMessage', { chat_id, text: texto, parse_mode: 'HTML', reply_markup: botoes() });
    const j = await r.json().catch(() => ({}));
    if (j.result) perguntas.push({ chat_id, message_id: j.result.message_id });
  }
}

async function fecharPerguntas(texto) {
  const abertas = perguntas;
  perguntas = [];
  for (const p of abertas) await api('editMessageText', { ...p, text: texto, parse_mode: 'HTML' }).catch(() => {});
  return abertas.length;
}

// clique nos botoes nt:on / nt:off / nt:no
async function handleCallback(cb, nome) {
  const { canSend } = require('./pix/orders'); // aqui dentro pra nao dar require circular
  const chatId = String(cb.message.chat.id);
  const answer = (text) => api('answerCallbackQuery', { callback_query_id: cb.id, text });
  if (!canSend(chatId)) return answer('Sem permissão para mudar o modo noturno.');
  const acao = String(cb.data).split(':')[1];
  if (acao === 'no') {
    await answer('Ok, nada mudou.');
    return fecharPerguntas(`${status()}\n<i>Ficou assim por decisão de ${fmt.escapeHtml(nome)}.</i>`);
  }
  const on = acao === 'on';
  if (on !== ehNoite()) {
    await answer(foraDoHorario(on).replace(/<[^>]+>/g, ''));
    return fecharPerguntas(`${status()}\n${foraDoHorario(on)}`);
  }
  if (on === ligado) {
    await answer(on ? 'Já está ativo.' : 'Já está desativado.');
    return fecharPerguntas(status());
  }
  await mudar(on, nome);
  await answer(on ? 'Modo noturno ativado.' : 'Modo noturno desativado.');
  const texto = `${status()}\n<i>${on ? 'Ativado' : 'Desativado'} por ${fmt.escapeHtml(nome)}.</i>`;
  if (await fecharPerguntas(texto)) return null; // a pergunta de cada um ja virou a resposta
  await api('deleteMessage', { chat_id: chatId, message_id: cb.message.message_id }).catch(() => {});
  return broadcast(texto);
}

// /noturno mostra e deixa mudar, /noturno on|off muda direto
async function comando({ chatId, text, name, reply }) {
  const { canSend } = require('./pix/orders');
  await carregar();
  const arg = (text.split(/\s+/)[1] || '').toLowerCase();
  if (arg === 'on' || arg === 'off') {
    if (!canSend(chatId)) return reply('⛔ Sem permissão para mudar o modo noturno.');
    if ((arg === 'on') === ligado) return reply(status());
    if ((arg === 'on') !== ehNoite()) return reply(foraDoHorario(arg === 'on'));
    await mudar(arg === 'on', name);
    return broadcast(`${status()}\n<i>${ligado ? 'Ativado' : 'Desativado'} por ${fmt.escapeHtml(name)}.</i>`);
  }
  // so mostra o botao se der pra mudar agora
  if (ligado === ehNoite()) return reply(`${status()}\n${foraDoHorario(!ligado)}`);
  return api('sendMessage', { chat_id: chatId, text: status(), parse_mode: 'HTML', reply_markup: botoes() });
}

// ms ate o proximo HH:MM de campo grande
function msAte(hhmm, now = Date.now()) {
  const [h, m] = hhmm.split(':').map(Number);
  const dia = Math.floor((now - TZ_OFFSET_MS) / 86400000) * 86400000 + TZ_OFFSET_MS;
  let alvo = dia + (h * 60 + m) * 60000;
  if (alvo <= now) alvo += 86400000;
  return alvo - now;
}

function agendar(hhmm, fn) {
  setTimeout(async () => {
    try { await carregar(); await fn(); } catch (err) { console.error('⚠️ Modo noturno:', err.message); }
    agendar(hhmm, fn);
  }, msAte(hhmm));
}

function scheduleNoturno() {
  carregar();
  agendar(ASK_ON, () => !ligado && perguntar(`🌙 São ${ASK_ON.replace(':00', 'h')}. <b>Ativar o modo noturno?</b>\nCom ele ligado, cada Pix fica limitado a <b>${fmt.escapeHtml(fmt.money(NIGHT_MAX))}</b> até alguém desativar.`));
  agendar(ASK_OFF, () => ligado && perguntar(`☀️ Bom dia! São ${ASK_OFF.replace(':00', 'h')}. <b>Desativar o modo noturno?</b>\nAgora o máximo é ${fmt.escapeHtml(fmt.money(NIGHT_MAX))} por Pix.`));
}

module.exports = { NIGHT_MAX, ehNoite, ativo, carregar, mudar, status, handleCallback, comando, scheduleNoturno, msAte };
