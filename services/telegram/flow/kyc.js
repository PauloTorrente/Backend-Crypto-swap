// /kyc: recebe as fotos, a IA le e pergunta o tipo do documento
const pix = require('../pix');
const kyc = require('../kyc.client');
const { begin, btn, cancelRow, ask, esc } = require('./session');
const { DOC_TYPES, kycReview } = require('./kyc.review');
const { kycSave } = require('./kyc.save');
const { readFreeText, merge } = require('./kyc.text');

// ---- /kyc
async function startKyc(ctx) {
  if (!kyc.configured()) {
    return ctx.sendTo(ctx.chatId, '⚠️ KYC não configurado no servidor (KYC_API_URL / KYC_API_USER / KYC_API_PASSWORD).');
  }
  kyc.wake(); // acorda o kyc enquanto manda a foto
  const s = begin(ctx.chatId, 'kyc', 'front');
  return ask(ctx, '🪪 <b>Cadastro KYC</b>\n\nManda a foto da <b>frente</b> do documento (CPF, CI ou NIE).\n' +
    '<i>Se quiser, escreve na legenda (ou depois) os dados que souber, a IA usa pra completar.</i>', [cancelRow(s)]);
}

function guessType(ex) {
  const num = String(ex.documento || '').replace(/[\s.\-/]/g, '');
  if (/^\d{11}$/.test(num) && pix.validCpf(num)) return 'CPF';
  if (/^[XYZ]\d{7}[A-Z]$/i.test(num)) return 'NIE';
  const all = Object.values(ex.campos_brutos || {}).join(' ').toUpperCase();
  if (/BOLIVIA|CEDULA DE IDENTIDAD|SEGIP/.test(all)) return 'CI';
  if (/ESPA[ÑN]A|EXTRANJERO|NIE\b/.test(all)) return 'NIE';
  if (/BRASIL|FEDERATIVA|CPF/.test(all)) return 'CPF';
  return null;
}

async function kycPhoto(ctx, s, msg, caption = '') {
  if (caption) s.data.typed = [s.data.typed, caption].filter(Boolean).join('\n'); // legenda da foto vale como texto
  const file = await ctx.download(msg);
  if (!file) return ask(ctx, 'Manda como <b>foto</b> (ou arquivo JPG, PNG ou PDF).', [cancelRow(s)]);
  if (s.step === 'front') {
    s.data.front = { ...file, filename: file.filename || 'frente.jpg' };
    // ja manda pra IA ler enquanto espera o verso
    s.data.reading = kyc
      .extractPreview(file.buffer, file.mime, s.data.front.filename)
      .catch((err) => ({ error: err.message }));
    s.step = 'back';
    return ask(ctx, '📄 Frente recebida, a IA já está lendo.\nAgora manda o <b>verso</b> (opcional).', [
      [btn(s, '⏭️ Pular verso', 'skipback')],
      cancelRow(s),
    ]);
  }
  if (s.step === 'back') {
    s.data.back = { ...file, filename: file.filename || 'verso.jpg' };
    return kycRead(ctx, s);
  }
  return ask(ctx, 'Já tenho as fotos. Use os botões acima, ou /cancelar.');
}

// texto digitado no lugar da foto: na frente vai direto, no verso junta com a foto
// texto antes da foto: guarda e continua pedindo a frente, que e obrigatoria
async function kycTyped(ctx, s, text) {
  s.data.typed = [s.data.typed, text].filter(Boolean).join('\n');
  if (s.step === 'back') return kycRead(ctx, s);
  return ask(ctx, '📝 Anotei. Agora manda a foto da <b>frente</b> do documento, ela é obrigatória.', [cancelRow(s)]);
}

async function kycRead(ctx, s) {
  s.step = 'reading';
  await ctx.sendTo(ctx.chatId, '🤖 Lendo os dados...');
  const ex = s.data.reading ? (await s.data.reading) || {} : { error: 'sem foto' };
  const files = [s.data.front, s.data.back].filter(Boolean);
  s.data.f = { nome: '', tipo: null, numero: '', nascimento: '', endereco: '', telefone: '', plataforma: 'WHATSAPP', obs: '' };
  let guess = null;
  let by = null;
  if (!ex.error) {
    guess = guessType(ex);
    merge(s.data.f, { nome: ex.nome, tipo: guess, numero: ex.documento, nascimento: ex.data_nascimento, endereco: ex.endereco });
    s.data.ia = { corrections: ex.correcoes_ia || [] };
    by = 'kyc';
  } else {
    s.data.ia = { error: ex.error };
  }
  // o kyc nao leu (ou a pessoa digitou): a ia daqui le a foto e o texto
  if (s.data.typed || (ex.error && files.length)) {
    const r = await readFreeText(s.data.typed || '', by ? [] : files);
    if (Object.keys(r.fields).length) {
      merge(s.data.f, r.fields);
      guess = s.data.f.tipo || guess;
      by = by ? `${by} + ${r.by}` : r.by;
      s.data.ia = { corrections: s.data.ia.corrections || [] };
    }
  }
  s.step = 'type';
  const head = by
    ? `✅ Lido${s.data.f.nome ? `: <b>${esc(s.data.f.nome)}</b>` : ''} <i>(${by})</i>.\n\n`
    : `⚠️ Não consegui ler: ${esc(ex.error)}\nVocê vai poder digitar os dados.\n\n`;
  return ask(ctx, `${head}Que documento é?` + (guess ? ` <i>(parece ${guess})</i>` : ''), [
    DOC_TYPES.map((t) => btn(s, t === guess ? `🤖 ${t}` : t, 'doc', t)),
    cancelRow(s),
  ]);
}

async function kycButton(ctx, s, action, arg) {
  if (action === 'skipback' && s.step === 'back') return kycRead(ctx, s);
  if (action === 'doc' && DOC_TYPES.includes(arg) && ['type', 'review'].includes(s.step)) {
    s.data.f.tipo = arg;
    return kycReview(ctx, s);
  }
  if (action === 'save' && s.step === 'review') return kycSave(ctx, s);
}

module.exports = { startKyc, guessType, kycPhoto, kycButton, kycTyped };
