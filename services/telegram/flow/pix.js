// respostas do /pix (texto e botoes)
const pix = require('../pix');
const brcode = require('../../pix.brcode');
const kyc = require('../kyc.client');
const { end, btn, cancelRow, ask, esc } = require('./session');
const { startPix, pixSearch, pixAskKey, pixSetKey, pixAskBob } = require('./pix.ask');
const { pixConfirm } = require('./pix.confirm');
const { showCode } = require('./pix.check');

async function pixText(ctx, s, text) {
  switch (s.step) {
    case 'search':
      return pixSearch(ctx, s, text);
    case 'p2pname': {
      const nome = text.replace(/\s+/g, ' ').slice(0, 80);
      if (nome.length < 2) return ask(ctx, 'Manda o nome (ou apelido da Binance) do cliente:', [cancelRow(s)]);
      s.data.client = { kind: 'P2P', nome };
      return pixAskKey(ctx, s);
    }
    case 'rapidoname': {
      const nome = text.replace(/\s+/g, ' ').slice(0, 80);
      if (nome.length < 2) return ask(ctx, 'Manda o nome do cliente, ou pula:', [[btn(s, '⏭ Pular (avulso)', 'semnome')], cancelRow(s)]);
      s.data.client = { kind: 'RAPIDO', nome };
      return pixAskKey(ctx, s);
    }
    case 'key': {
      const qr = brcode.extract(text);
      if (qr) {
        const r = pix.parseCopiaECola(qr.code);
        if (r.error) return ask(ctx, `❌ ${esc(r.error)} Manda de novo:`, [cancelRow(s)]);
        return pixSetKey(ctx, s, r.fields);
      }
      const key = pix.parseKey(text);
      if (!key) {
        return ask(ctx, '❌ Chave Pix inválida. Manda CPF, CNPJ, e-mail, celular (+55...), chave aleatória ou copia e cola:', [
          cancelRow(s),
        ]);
      }
      return pixSetKey(ctx, s, { pix_key: key.key, key_type: key.type });
    }
    case 'amount': {
      const v = pix.parseAmount(text);
      if (!(v > 0)) return ask(ctx, '❌ Valor inválido. Ex.: <code>1.500,00</code>', [cancelRow(s)]);
      s.data.fields.amount = v;
      return pixAskBob(ctx, s);
    }
    case 'bob': {
      const v = pix.parseAmount(text.replace(/^(bs|bob)\s*/i, '').replace(/\s*(bs|bob)$/i, ''));
      if (!(v > 0)) return ask(ctx, '❌ Valor inválido. Ex.: <code>2.100</code>', [cancelRow(s)]);
      s.data.bob = v;
      return pixConfirm(ctx, s);
    }
    default:
      return ask(ctx, 'Use os botões acima, ou /cancelar.');
  }
}

async function pixButton(ctx, s, action, arg) {
  if (action === 'who' && arg === 'kyc') {
    if (!kyc.configured()) {
      return ask(ctx, '⚠️ KYC não configurado no servidor (KYC_API_URL / KYC_API_USER / KYC_API_PASSWORD).', [
        [btn(s, '🆕 Seguir como novo (P2P)', 'who', 'p2p')],
        cancelRow(s),
      ]);
    }
    s.step = 'search';
    return ask(ctx, '🔎 Manda o <b>código</b> ou o <b>nome</b> do cliente:', [cancelRow(s)]);
  }
  if (action === 'who' && arg === 'direto') {
    s.data.client = { kind: 'DIRETO', nome: 'Transferência direta' };
    return pixAskKey(ctx, s);
  }
  if (action === 'who' && arg === 'p2p') {
    s.step = 'p2pname';
    return ask(ctx, '🆕 Nome do cliente (ex.: apelido na Binance):', [cancelRow(s)]);
  }
  if (action === 'who' && arg === 'rapido') {
    s.step = 'rapidoname';
    return ask(ctx, '⚡ <b>Câmbio rápido</b>: cliente que passa uma vez, sem KYC.\nNome do cliente (opcional):', [
      [btn(s, '⏭ Pular (avulso)', 'semnome')],
      cancelRow(s),
    ]);
  }
  if (action === 'semnome' && s.step === 'rapidoname') {
    s.data.client = { kind: 'RAPIDO', nome: 'Avulso' };
    return pixAskKey(ctx, s);
  }
  if (action === 'cli' && s.step === 'search') {
    const c = (s.data.results || [])[Number(arg)];
    if (!c) return;
    if (c.estado_kyc === 'BLOQUEADO') {
      end(ctx.chatId);
      return ctx.sendTo(ctx.chatId, `⛔ <b>${esc(showCode(c.codigo))} · ${esc(c.nome)}</b> está <b>BLOQUEADO</b> no KYC. Pix não iniciado.`);
    }
    s.data.client = {
      kind: 'KYC', id: c.id, codigo: c.codigo, nome: c.nome, numero: c.numero,
      estado_kyc: c.estado_kyc, alerta: Boolean(c.lista_restritiva_alerta),
    };
    return pixAskKey(ctx, s);
  }
  if (action === 'key' && s.step === 'key') {
    const k = s.data.keys[Number(arg)];
    if (k) return pixSetKey(ctx, s, { pix_key: k.key, key_type: k.type });
  }
  if (action === 'nobob' && s.step === 'bob') {
    s.data.bob = null;
    return pixConfirm(ctx, s);
  }
}

module.exports = { startPix, pixText, pixButton };
