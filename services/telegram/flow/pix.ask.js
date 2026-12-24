// perguntas do /pix: cliente, chave, valor e bob
const fmt = require('../format');
const pix = require('../pix');
const kyc = require('../kyc.client');
const gowd = require('../../gowd.service');
const { begin, end, btn, cancelRow, ask, esc } = require('./session');
const { KEY_LABEL, clientLabel, keyCheck, showCode } = require('./pix.check');
const { pixConfirm } = require('./pix.confirm');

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

async function pixAskKey(ctx, s) {
  s.step = 'key';
  const c = s.data.client;
  const keys = c.kind === 'RAPIDO' ? [] : await pix.keyHistory(c.kind === 'KYC' ? { client_code: c.codigo } : { client_name: c.nome });
  s.data.keys = keys.slice(0, 5);
  const notes = [];
  if (c.estado_kyc === 'PENDENTE') notes.push('⏳ KYC deste cliente ainda <b>pendente</b>.');
  if (c.alerta) notes.push('⚠️ Cliente com <b>alerta em lista restritiva</b> no KYC.');
  const text =
    `👤 <b>${esc(clientLabel(c))}</b>\n` +
    (notes.length ? notes.join('\n') + '\n' : '') +
    '\n🔑 Manda a <b>chave Pix</b> (ou o Pix copia e cola)' +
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
    await ctx.sendTo(ctx.chatId, `${s.data.check}\n💰 Valor do código: <b>${esc(fmt.money(fields.amount))}</b>`);
    return pixAskBob(ctx, s);
  }
  s.step = 'amount';
  const lida = fields.key_type === 'QRCODE' ? '' : `🔑 ${KEY_LABEL[fields.key_type] || fields.key_type}: <code>${esc(fields.pix_key)}</code>\n`; // mostra o que leu do texto
  return ask(ctx, `${lida}${s.data.check}\n\n💰 Quanto em <b>reais</b> vai o Pix?`, [cancelRow(s)]);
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

async function pixAskBob(ctx, s) {
  if (!(await checkLimits(ctx, s.data.fields.amount))) {
    if (s.data.fields.fixo) {
      end(ctx.chatId); // valor ja vem no codigo, nao da pra trocar
      return;
    }
    s.step = 'amount';
    return;
  }
  // transferencia direta nao tem cambio, vai direto pro confirmar
  if (s.data.client.kind === 'DIRETO') {
    s.data.bob = null;
    return pixConfirm(ctx, s);
  }
  s.step = 'bob';
  const semCambio = s.data.client.kind === 'RAPIDO' ? [] : [[btn(s, '➖ Sem câmbio (só o Pix)', 'nobob')]];
  return ask(ctx, '💱 E quantos <b>BOB</b> o cliente vai mandar?', [...semCambio, cancelRow(s)]);
}

module.exports = { startPix, pixSearch, pixAskKey, pixSetKey, pixAskBob, checkLimits };
