// respostas do /pix (texto e botoes)
const pix = require('../pix');
const brcode = require('../../pix.brcode');
const kyc = require('../kyc.client');
const { end, btn, cancelRow, ask, esc, nomeValido } = require('./session');
const { startPix, pixSearch, pixSetKey, pixCambio, pixFechar, pedirReais } = require('./pix.ask');
const { usarCodigo, pedirChave } = require('./pix.qr');
const cambio = require('./cambio');
const { showCode, KEY_LABEL } = require('./pix.check');

// o lado que faltava: reais do pix, ou bolivianos quando o codigo ja tinha o valor
function pixValor(ctx, s, v) {
  if (!v) return null;
  const { tem, valor } = s.data.conta;
  if (tem === 'BRL') return pixFechar(ctx, s, v);
  s.data.fields.amount = v;
  return pixFechar(ctx, s, valor);
}

async function pixText(ctx, s, text) {
  switch (s.step) {
    case 'search':
      return pixSearch(ctx, s, text);
    case 'p2pname': {
      const nome = text.replace(/\s+/g, ' ').slice(0, 80);
      if (nome.length < 2) return ask(ctx, 'Manda o nome (ou apelido da Binance) do cliente:', [cancelRow(s)]);
      s.data.client = { kind: 'P2P', nome };
      return pedirChave(ctx, s);
    }
    case 'rapidoname': {
      const nome = text.replace(/\s+/g, ' ').slice(0, 80);
      if (!nomeValido(nome)) return ask(ctx, '❌ Manda o <b>nome e sobrenome</b> do cliente (sai no comprovante):', [cancelRow(s)]);
      s.data.client = { kind: 'RAPIDO', nome };
      return pedirChave(ctx, s);
    }
    case 'key': {
      const qr = brcode.extract(text);
      if (qr) return usarCodigo(ctx, s, qr.code);
      const chaves = pix.acharChaves(text);
      if (chaves.length > 1) { // nao adivinha: quem manda o pix escolhe
        const ini = (s.data.achadas || []).length; // soma no fim, assim os botoes antigos continuam certos
        s.data.achadas = [...(s.data.achadas || []), ...chaves];
        return ask(ctx, '🔑 Achei <b>mais de uma chave</b> nesse texto. Qual é a certa?', [
          ...chaves.map((k, i) => [btn(s, `${KEY_LABEL[k.type] || k.type}: ${k.key}`.slice(0, 60), 'achada', ini + i)]),
          cancelRow(s),
        ]);
      }
      const [key] = chaves;
      if (!key) {
        return ask(ctx, '❌ Chave Pix inválida. Manda CPF, CNPJ, e-mail, celular (+55...), chave aleatória, copia e cola ou a foto do QR:', [
          cancelRow(s),
        ]);
      }
      return pixSetKey(ctx, s, { pix_key: key.key, key_type: key.type });
    }
    case 'amount': {
      const v = pix.parseAmount(text);
      if (!(v > 0)) return ask(ctx, '❌ Não entendi. Qual o valor do Pix em <b>reais</b>? Ex.: <code>1.500,00</code>', [cancelRow(s)]);
      s.data.fields.amount = v;
      return pixFechar(ctx, s, null);
    }
    case 'bob': {
      const v = cambio.lerValor(text);
      if (!(v > 0)) return ask(ctx, '❌ Não entendi. Quantos <b>bolivianos</b> o cliente mandou? Ex.: <code>2.100</code>', [cancelRow(s)]);
      return pixCambio(ctx, s, 'BOB', v);
    }
    case 'ctaxa':
    case 'cmao':
      return pixValor(ctx, s, await cambio.texto(ctx, s, text));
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
    return pedirChave(ctx, s);
  }
  if (action === 'who' && arg === 'p2p') {
    s.step = 'p2pname';
    return ask(ctx, '🆕 Nome do cliente (ex.: apelido na Binance):', [cancelRow(s)]);
  }
  if (action === 'who' && arg === 'rapido') {
    s.step = 'rapidoname';
    return ask(ctx, '⚡ <b>Câmbio rápido</b>: cliente que passa uma vez, sem KYC.\n👤 Manda o <b>nome completo</b> do cliente (sai no comprovante):', [cancelRow(s)]);
  }
  if (action === 'cli' && s.step === 'search') {
    const c = (s.data.results || [])[Number(arg)];
    if (!c) return;
    if (c.estado_kyc === 'BLOQUEADO') {
      end(ctx.chatId);
      return ctx.sendTo(ctx.chatId, `⛔ <b>${esc(showCode(c.codigo))} · ${esc(c.nome)}</b> está <b>BLOQUEADO</b> no KYC. Pix não iniciado.`);
    }
    s.data.client = {
      kind: 'KYC', id: c.id, codigo: c.codigo, nome: c.nome, numero: c.numero, telefone: c.telefone,
      estado_kyc: c.estado_kyc, alerta: Boolean(c.lista_restritiva_alerta),
    };
    return pedirChave(ctx, s);
  }
  if (action === 'key' && s.step === 'key') {
    const k = s.data.keys[Number(arg)];
    if (k) return pixSetKey(ctx, s, { pix_key: k.key, key_type: k.type });
  }
  if (action === 'achada' && s.step === 'key') {
    const k = (s.data.achadas || [])[Number(arg)];
    if (k) return pixSetKey(ctx, s, { pix_key: k.key, key_type: k.type });
  }
  if (action === 'nobob' && ['bob', 'modo'].includes(s.step)) {
    return s.data.fields.fixo ? pixFechar(ctx, s, null) : pedirReais(ctx, s);
  }
  return pixValor(ctx, s, await cambio.botao(ctx, s, action));
}

module.exports = { startPix, pixText, pixButton };
