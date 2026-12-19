// conversa com a api do telegram e manda mensagem pra todo mundo inscrito
const crypto = require('crypto');
const { DataTypes } = require('sequelize');
const sequelize = require('../../config/database');

const Subscriber = require('../../api/telegram/telegram.model')(sequelize, DataTypes);

const TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const API = `https://api.telegram.org/bot${TOKEN}`;
const FIXED_CHAT_IDS = (process.env.TELEGRAM_CHAT_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
// segredo que o telegram manda no header do webhook, sai do proprio token
const WEBHOOK_SECRET = crypto.createHash('sha256').update(`webhook:${TOKEN}`).digest('hex').slice(0, 48);

const enabled = () => Boolean(TOKEN);

// cria as colunas novas (username, aprovado) na tabela antiga; quem ja existia fica pendente
let schemaOk = false;
async function ensureSubscribers() {
  if (schemaOk) return;
  const qi = sequelize.getQueryInterface();
  const table = Subscriber.getTableName();
  const cols = await qi.describeTable(table);
  for (const name of ['username', 'aprovado', 'aprovado_em']) {
    if (!cols[name]) await qi.addColumn(table, name, Subscriber.rawAttributes[name]);
  }
  schemaOk = true;
}

async function api(method, params) {
  const res = await fetch(`${API}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) console.error(`⚠️ Telegram ${method} ${res.status}: ${await res.text()}`);
  return res;
}

const sendTo = (chatId, text, replyMarkup) =>
  api('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true, ...(replyMarkup && { reply_markup: replyMarkup }) });

async function recipients() {
  let subs = [];
  try {
    await ensureSubscribers();
    // so quem foi aprovado no PC recebe as notificacoes
    subs = (await Subscriber.findAll({ attributes: ['chat_id'], where: { aprovado: true } })).map((s) => s.chat_id);
  } catch (err) {
    console.error('⚠️ Telegram: erro ao ler inscritos:', err.message);
  }
  return [...new Set([...FIXED_CHAT_IDS, ...subs])];
}

// manda pra todos, nunca da throw pra nao derrubar quem chamou
async function broadcast(text, replyMarkup) {
  if (!enabled()) return;
  try {
    for (const chatId of await recipients()) {
      const res = await sendTo(chatId, text, replyMarkup);
      if (res.status === 403) await Subscriber.destroy({ where: { chat_id: chatId } }); // bloqueou o bot
    }
  } catch (err) {
    console.error('⚠️ Falha ao notificar Telegram:', err.message);
  }
}

// mesma coisa mas com imagem png
async function broadcastPhoto(png, caption, filename = 'comprovante.png') {
  if (!enabled()) return;
  try {
    for (const chatId of await recipients()) {
      const form = new FormData();
      form.append('chat_id', chatId);
      form.append('caption', caption);
      form.append('parse_mode', 'HTML');
      form.append('photo', new Blob([png], { type: 'image/png' }), filename);
      const res = await fetch(`${API}/sendPhoto`, { method: 'POST', body: form, signal: AbortSignal.timeout(20000) });
      if (!res.ok) console.error(`⚠️ Telegram sendPhoto ${res.status}: ${await res.text()}`);
    }
  } catch (err) {
    console.error('⚠️ Falha ao enviar comprovante pro Telegram:', err.message);
  }
}

// manda uma imagem pra um chat so, com botoes se precisar
async function sendPhoto(chatId, png, caption, filename, replyMarkup) {
  const form = new FormData();
  form.append('chat_id', chatId);
  form.append('caption', caption);
  form.append('parse_mode', 'HTML');
  if (replyMarkup) form.append('reply_markup', JSON.stringify(replyMarkup));
  form.append('photo', new Blob([png], { type: 'image/png' }), filename);
  const res = await fetch(`${API}/sendPhoto`, { method: 'POST', body: form, signal: AbortSignal.timeout(20000) });
  if (!res.ok) console.error(`⚠️ Telegram sendPhoto ${res.status}: ${await res.text()}`);
  return res;
}

// manda um arquivo (excel do relatorio) pra um chat
async function sendDocument(chatId, buffer, filename, caption = '') {
  const form = new FormData();
  form.append('chat_id', chatId);
  if (caption) form.append('caption', caption);
  form.append('parse_mode', 'HTML');
  form.append('document', new Blob([buffer]), filename);
  const res = await fetch(`${API}/sendDocument`, { method: 'POST', body: form, signal: AbortSignal.timeout(30000) });
  if (!res.ok) console.error(`⚠️ Telegram sendDocument ${res.status}: ${await res.text()}`);
  return res;
}

// baixa a foto que mandaram no chat
async function downloadFile(msg) {
  let fileId;
  let mime = 'image/jpeg';
  let filename = null;
  if (msg.photo && msg.photo.length) {
    fileId = msg.photo[msg.photo.length - 1].file_id; // a ultima e a maior
  } else if (msg.document && /^(image\/(jpeg|png)|application\/pdf)$/.test(msg.document.mime_type || '')) {
    fileId = msg.document.file_id;
    mime = msg.document.mime_type;
    filename = msg.document.file_name || null;
  } else {
    return null;
  }
  const info = await (await api('getFile', { file_id: fileId })).json();
  if (!info.ok) throw new Error('não consegui baixar o arquivo do Telegram');
  const res = await fetch(`https://api.telegram.org/file/bot${TOKEN}/${info.result.file_path}`, {
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`download do Telegram falhou (HTTP ${res.status})`);
  return { buffer: Buffer.from(await res.arrayBuffer()), mime, filename };
}

module.exports = { Subscriber, ensureSubscribers, WEBHOOK_SECRET, enabled, api, sendTo, broadcast, broadcastPhoto, sendPhoto, sendDocument, downloadFile };
