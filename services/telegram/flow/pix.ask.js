// perguntas do /pix: cliente, chave, bob que entrou e cambio
const fmt = require('../format');
const pix = require('../pix');
const kyc = require('../kyc.client');
const gowd = require('../../gowd.service');
const { begin, end, btn, cancelRow, ask, esc } = require('./session');
const { KEY_LABEL, clientLabel, keyCheck, showCode } = require('./pix.check');
const { pixConfirm } = require('./pix.confirm');
const cambio = require('./cambio');

const MAX_RESULTS = 8;

// ---- /pix
async function startPix(ctx) {
  if (!pix.canSend(ctx.chatId)) return ctx.sendTo(ctx.chatId, '⛔ Você não tem permissão para enviar Pix pelo bot.');
  if (!gowd.configured()) return ctx.sendTo(ctx.chatId, '⚠️ Envio de Pix não configurado no servidor (credenciais GOWD).');
  kyc.wake(); // ja vai acordando o kyc enquanto escolhe
  const s = begin(ctx.chatId, 'pix', 'who');
  return ask(ctx, '💸 <b>Novo Pix</b>\n\nÉ pra quem?', [
    [btn(s, '🔁 Cliente recorrente (KYC)', 'who', 'kyc')],
    [btn(s, '🆕 Cliente novo (P2P)', 'who', 'p2p')],
    [btn(s, '⚡ Câmbio rápido (cliente avulso)', 'who', 'rapido')],
    [btn(s, '➡️ Transferência direta (sem câmbio)', 'who', 'direto')],
    cancelRow(s),
  ]);
}

async function pixSearch(ctx, s, term) {
  if (term.length < 2) return ask(ctx, 'Manda pelo menos 2 letras do nome, ou o código.', [cancelRow(s)]);
  await ctx.sendTo(ctx.chatId, '🔎 Procurando no KYC...');
  const list = (await kyc.search(term)) || [];
  const t = term.toLowerCase();
  list.sort((a, b) => (String(b.codigo).toLowerCase() === t) - (String(a.codigo).toLowerCase() === t));
  if (!list.length) {
    return ask(ctx, `Nenhum cliente com “${esc(term)}” no KYC.\nTenta outro nome ou código, ou cadastre com /kyc.`, [
      [btn(s, '🆕 Seguir como novo (P2P)', 'who', 'p2p')],
      cancelRow(s),
    ]);
  }
  s.data.results = list.slice(0, MAX_RESULTS);
  const flag = (c) =>
    c.estado_kyc === 'BLOQUEADO' ? '⛔ ' : c.lista_restritiva_alerta ? '⚠️ ' : c.estado_kyc === 'PENDENTE' ? '⏳ ' : '';
  const more = list.length > MAX_RESULTS ? `\n<i>Mostrando ${MAX_RESULTS} de ${list.length}: escreva mais do nome para filtrar.</i>` : '';
  return ask(ctx, `Achei ${list.length} cliente(s). Qual é?${more}\n<i>Ou manda outro nome/código.</i>`, [
    ...s.data.results.map((c, i) => [btn(s, `${flag(c)}${showCode(c.codigo)} · ${c.nome.replace(/\s+/g, ' ')}`.slice(0, 60), 'cli', i)]),
    cancelRow(s),
  ]);
}

// avisos do kyc sobre o cliente
function avisos(c) {
  const notes = [];
  if (c.estado_kyc === 'PENDENTE') notes.push('⏳ KYC deste cliente ainda <b>pendente</b>.');
  if (c.alerta) notes.push('⚠️ Cliente com <b>alerta em lista restritiva</b> no KYC.');
  return notes;
}

async function pixAskKey(ctx, s) {
  s.step = 'key';
  const c = s.data.client;
  const keys = c.kind === 'RAPIDO' ? [] : await pix.keyHistory(c.kind === 'KYC' ? { client_code: c.codigo } : { client_name: c.nome });
  s.data.keys = keys.slice(0, 5);
  const notes = avisos(c);
  const text =
    `👤 <b>${esc(clientLabel(c))}</b>\n` +
    (notes.length ? notes.join('\n') + '\n' : '') +
    '\n🔑 Manda a <b>chave Pix</b> (ou o copia e cola, ou a foto do QR)' +
    (s.data.keys.length ? ', ou escolhe uma já usada:' : ':');
  return ask(ctx, text, [
    ...s.data.keys.map((k, i) => [btn(s, `${KEY_LABEL[k.type] || k.type}: ${k.key} (${k.count}x)`.slice(0, 60), 'key', i)]),
    cancelRow(s),
  ]);
}

async function pixSetKey(ctx, s, fields) {
  s.data.fields = fields;
  s.data.check = keyCheck(s);
  if (fields.amount) {
    await ask(ctx, `${s.data.check}\n💰 Valor do código: <b>${esc(fmt.money(fields.amount))}</b>`);
    return pixFixo(ctx, s);
  }
  const lida = fields.key_type === 'QRCODE' ? '' : `🔑 ${KEY_LABEL[fields.key_type] || fields.key_type}: <code>${esc(fields.pix_key)}</code>\n`; // mostra o que leu do texto
  const antes = `${lida}${s.data.check}\n\n`;
  return s.data.client.kind === 'DIRETO' ? pedirReais(ctx, s, antes) : pedirBob(ctx, s, antes);
}

async function checkLimits(ctx, amount) {
  if (amount > pix.maxValue()) {
    await ctx.sendTo(ctx.chatId, `⛔ Acima do ${esc(pix.maxLabel())}. Manda outro valor.`);
    return false;
  }
  const today = await pix.sentToday();
  if (today + amount > pix.DAILY_LIMIT) {
    await ctx.sendTo(
      ctx.chatId,
      `⛔ Passa do limite diário do bot: já enviado hoje ${esc(fmt.money(today))} de ${esc(fmt.money(pix.DAILY_LIMIT))}.`
    );
    return false;
  }
  return true;
}

const semCambio = (s) => (s.data.client.kind === 'RAPIDO' ? [] : [[btn(s, '➖ Sem câmbio (só o Pix)', 'nobob')]]);

function pedirReais(ctx, s, antes = '') {
  s.step = 'amount';
  return ask(ctx, `${antes}💰 Quanto em <b>reais</b> vai o Pix?`, [cancelRow(s)]);
}

function pedirBob(ctx, s, antes = '') {
  s.step = 'bob';
  return ask(ctx, `${antes}💱 Quantos <b>bolivianos</b> o cliente mandou?`, [...semCambio(s), cancelRow(s)]);
}

// ja sabe um lado, falta o cambio: bob digitado, ou os reais que vieram no codigo
function pixCambio(ctx, s, tem, valor) {
  const c = s.data.client;
  return cambio.abrir(ctx, s, { recebe: 'BOB', tem, valor, tel: c.telefone, extra: tem === 'BRL' ? semCambio(s) : [] });
}

// codigo com valor: os reais nao mudam, entao calcula os bolivianos
async function pixFixo(ctx, s) {
  if (!(await checkLimits(ctx, s.data.fields.amount))) {
    end(ctx.chatId); // valor ja vem no codigo, nao da pra trocar
    return null;
  }
  return s.data.client.kind === 'DIRETO' ? pixFechar(ctx, s, null) : pixCambio(ctx, s, 'BRL', s.data.fields.amount);
}

// tem os dois lados (bob null = sem cambio): confere o limite e mostra o cartao
async function pixFechar(ctx, s, bob) {
  s.data.bob = bob;
  if (await checkLimits(ctx, s.data.fields.amount)) return pixConfirm(ctx, s);
  if (s.data.fields.fixo) return end(ctx.chatId);
  return bob ? pedirBob(ctx, s) : pedirReais(ctx, s);
}

module.exports = { startPix, pixSearch, pixAskKey, pixSetKey, avisos, pixCambio, pixFechar, pedirReais, checkLimits };
