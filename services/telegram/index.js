// bot do telegram: recebe as mensagens do webhook e manda pro lugar certo
const bot = require('./bot');
const fmt = require('./format');
const pix = require('./pix');
const flow = require('./flow');
const commands = require('./commands');
const nota = require('./nota');
const cobro = require('./cobro');
const taxa = require('./taxa');
const zap = require('./zap');
const comprovante = require('./comprovante');
const { listUsers } = require('./usuarios');
const noturno = require('./noturno');
const { handleStart } = require('./access');
const { setup } = require('./setup');
const { notifyLogin, notifyGowdEvent } = require('./notify');

const { Subscriber, ensureSubscribers, api, sendTo, broadcast, downloadFile } = bot;
const nameOf = (from = {}, fallback) => (from.username ? `@${from.username}` : from.first_name || fallback);

// clique em botao: pix:... e do cartao de confirmar, f:... e das conversas
async function handleCallback(cb) {
  if (!cb.message) return;
  const data = String(cb.data || '');
  const chatId = String(cb.message.chat.id);
  await ensureSubscribers();
  const s = await Subscriber.findByPk(chatId);
  const isSubscriber = Boolean(s && s.aprovado); // pendente nao clica em nada
  if (data.startsWith('pix:')) return pix.handlePixCallback({ cb, isSubscriber, api, broadcast });
  if (data.startsWith('nt:')) return isSubscriber ? noturno.handleCallback(cb, nameOf(cb.from, chatId)) : null;
  if (!/^(f:|nf|qr:|tx:|zp:|rl:)/.test(data)) return;
  if (!isSubscriber) return api('answerCallbackQuery', { callback_query_id: cb.id, text: 'Sem permissão.' });
  const ctx = { chatId, name: nameOf(cb.from, chatId), api, sendTo, download: downloadFile };
  if (data.startsWith('qr:')) return cobro.handleCallback(ctx, cb);
  if (data.startsWith('tx:')) return taxa.handleCallback(ctx, cb);
  if (data.startsWith('zp:')) return zap.handleCallback(ctx, cb);
  if (data.startsWith('rl:')) return require('../relatorio').handleCallback(ctx, cb);
  // nf:pedido = emitir nota do pix, nfx:nota = cancelar nota
  if (data.startsWith('nf')) {
    await api('answerCallbackQuery', { callback_query_id: cb.id });
    const [kind, id] = data.split(':');
    return kind === 'nfx' ? nota.startCancel(ctx, id) : nota.startNota(ctx, id);
  }
  return flow.handleCallback(ctx, cb);
}

// se mandar comando no meio de uma conversa ou esperando codigo, cancela
async function cancelRunning(ctx, text, reply) {
  const { chatId } = ctx;
  const hadFlow = flow.active(chatId);
  flow.end(chatId);
  flow.limpar(ctx);
  const hadCode = await pix.cancelPendingCode(chatId, api);
  if (text.startsWith('/cancelar')) {
    await reply(hadCode ? '🚫 Pix cancelado.' : hadFlow ? '🚫 Cancelado.' : 'Nada para cancelar.');
    return true;
  }
  if (hadCode) await reply('🚫 Pix que esperava o código foi cancelado.');
  return false;
}

async function handleUpdate(update) {
  if (update && update.callback_query) return handleCallback(update.callback_query);
  const msg = update && update.message;
  if (!msg || !msg.chat) return;
  const text = String(msg.text || msg.caption || '').trim();
  const hasFile = Boolean(msg.photo || msg.document);
  if (!text && !hasFile) return;

  const chatId = String(msg.chat.id);
  const name = nameOf(msg.from, chatId);
  const reply = (t) => sendTo(chatId, t);
  await ensureSubscribers();
  const sub = await Subscriber.findByPk(chatId);
  const ctx = { chatId, name, api, sendTo, download: downloadFile, comandoId: text.startsWith('/') ? msg.message_id : null };
  const username = msg.from && msg.from.username ? msg.from.username : null;

  if (text.startsWith('/start')) return handleStart({ chatId, name, username, text, messageId: msg.message_id, sub, reply });
  if (!sub) return reply('🔒 Bot privado. Para ter acesso: <code>/start SUA_SENHA</code>');
  if (username && sub.username !== username) await sub.update({ username, name }); // guarda o @ pra aparecer no PC
  // senha certa mas ainda nao aprovado no PC: so pode sair
  if (!sub.aprovado) {
    if (/^\/stop\b/.test(text)) return commands['/stop']({ chatId, text, sub, reply });
    return reply('⏳ Seu acesso está <b>aguardando aprovação</b> do administrador.');
  }

  if (text.startsWith('/')) {
    if (await cancelRunning(ctx, text, reply)) return;
  } else if (pix.awaitingCode(chatId)) {
    return pix.handleCode({ chatId, text, messageId: msg.message_id, api, broadcast });
  } else if (await flow.handleMessage(ctx, msg, text)) {
    return;
  }

  // mexe em dinheiro ou no cambio do cliente: so quem pode mandar pix
  if (/^\/(credito|premium|quieto|pagarbob|lancamento)\b/.test(text) && !pix.canSend(chatId)) return reply('⛔ Você não tem permissão para esse comando.');
  if (text.startsWith('/kyc')) return flow.startKyc(ctx);
  if (/^\/usuarios\b/.test(text)) return listUsers(reply);
  if (/^\/noturno\b/.test(text)) return noturno.comando({ chatId, text, name, reply });
  if (/^\/credito\b/.test(text)) return require('../zap/credito').comando(ctx, text);
  if (/^\/pagarbob\b/.test(text)) return require('./pagarbob').start(ctx);
  if (/^\/quieto\b/.test(text)) return require('../zap/quieto').comando(ctx, text);
  if (/^\/premium\b/.test(text)) return require('../zap/premium').comando(ctx, text);
  if (/^\/cobros\b/.test(text)) return cobro.listCobros(ctx);
  if (/^\/cobrar\b/.test(text)) return cobro.comando(ctx, text);
  if (/^\/extrato\b/.test(text)) return require('./movimentos').comando(ctx);
  if (/^\/relatorio\b/.test(text)) return require('../relatorio').comando(ctx);
  if (/^\/lancamento\b/.test(text)) return require('../relatorio/manual').comando(ctx, text);
  if (/^\/taxa\b/.test(text)) return taxa.comando(ctx);
  if (/^\/anuncios\b/.test(text)) return taxa.anuncios(ctx);
  if (/^\/notas\b/.test(text)) return nota.listNotas(ctx);
  if (/^\/nota\b/.test(text)) return nota.pickPix(ctx, text);
  if (/^\/comprovante\b/.test(text)) return comprovante.comando(ctx);
  if (hasFile) return reply('📎 Para cadastrar um documento, use /kyc.');
  // /pix sozinho abre o passo a passo, com chave e valor vai direto
  if (/^\/pix(@\S+)?$/.test(text)) return flow.startPix(ctx);
  if (text.startsWith('/pix') || /^000201\S*.*6304[0-9A-Fa-f]{4}/s.test(text)) {
    return pix.handlePixCommand({ chatId, name, text, api, sendTo });
  }
  const cmd = commands[text.split(/[\s@]/)[0].toLowerCase()];
  if (cmd) return cmd({ chatId, text, sub, reply });
  if (await taxa.conversao(ctx, text)) return; // "15 reais" ou "100 bob"
  return reply('<b>O que você precisa?</b>\n💸 /pix · /pagarbob · /cobrar\n💱 /taxa · /lucro · /cambio\n🏦 /saldo · /extrato · /hoje · /relatorio\n' +
    fmt.recolhido('Outros comandos', ['/cobros · /anuncios · /credito · /premium · /quieto', '/kyc · /nota · /notas · /comprovante · /lancamento', '/noturno · /usuarios · /cancelar · /status · /stop']));
}

module.exports = {
  Subscriber,
  handleAprovacao: require('./aprovacao').handleAprovacao,
  WEBHOOK_SECRET: bot.WEBHOOK_SECRET,
  setup,
  handleUpdate,
  notifyLogin,
  notifyGowdEvent,
  broadcast,
};
