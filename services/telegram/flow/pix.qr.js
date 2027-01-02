// pix por codigo: copia e cola escrito ou foto do qr
const pix = require('../pix');
const brcode = require('../../pix.brcode');
const dinamico = require('../../pix.dinamico');
const qr = require('../../zap/qr');
const { cancelRow, ask, esc } = require('./session');
const { pixAskKey, pixSetKey, avisos } = require('./pix.ask');

const FOTO_MAX = 9 * 1024 * 1024;
const ANTES = ['who', 'search', 'p2pname', 'rapidoname']; // ainda nao escolheu o cliente

async function usarCodigo(ctx, s, code) {
  const r = pix.parseCopiaECola(code);
  if (r.error) return ask(ctx, `❌ ${esc(r.error)} Manda de novo:`, [cancelRow(s)]);
  if (r.q.url) { // dinamico: o valor esta no banco de quem cobra
    const d = await dinamico.consultar(r.q.url);
    if (d.erro) return ask(ctx, `❌ ${esc(d.erro)} Manda outro:`, [cancelRow(s)]);
    if (d.amount) Object.assign(r.fields, { amount: d.amount, receiver_name: d.name || r.fields.receiver_name });
    else if (!r.fields.amount) await ask(ctx, '⚠️ Não consegui ler o valor dessa cobrança no banco. Confira o valor antes de digitar.');
  }
  r.fields.fixo = Boolean(r.fields.amount); // valor do codigo nao da pra trocar
  return pixSetKey(ctx, s, r.fields);
}

// cliente escolhido: pede a chave, ou usa o qr que ja tinha chegado
async function pedirChave(ctx, s) {
  const code = s.data.codigo;
  if (!code) return pixAskKey(ctx, s);
  Object.assign(s.data, { codigo: null, keys: [] });
  s.step = 'key';
  const notas = avisos(s.data.client);
  if (notas.length) await ctx.sendTo(ctx.chatId, notas.join('\n'));
  return usarCodigo(ctx, s, code);
}

async function foto(ctx, s, msg) {
  if (s.step !== 'key' && !ANTES.includes(s.step)) return ask(ctx, 'Já tenho a chave. Responda a pergunta acima, ou /cancelar.');
  const f = await ctx.download(msg);
  const texto = f && /^image\//.test(f.mime) && f.buffer.length <= FOTO_MAX ? qr.textoDaFoto(f.buffer) : null;
  const achado = texto && brcode.extract(texto);
  if (!achado) {
    return ask(ctx, texto ? '❌ Li o QR, mas ele <b>não é de Pix</b>. Manda outro, ou o copia e cola.'
      : '❌ Não consegui ler o QR. Manda a foto mais de perto e sem reflexo, ou o copia e cola.', s.step === 'key' ? [cancelRow(s)] : undefined);
  }
  if (s.step === 'key') return usarCodigo(ctx, s, achado.code);
  s.data.codigo = achado.code;
  return ask(ctx, '📷 <b>QR lido e guardado.</b> Agora responda a pergunta acima: de quem é?');
}

module.exports = { usarCodigo, pedirChave, foto };
