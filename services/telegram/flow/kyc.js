// /kyc: recebe as fotos, a IA le e pergunta o tipo do documento
const pix = require('../pix');
const kyc = require('../kyc.client');
const { begin, btn, cancelRow, ask, esc } = require('./session');
const { DOC_TYPES, kycReview } = require('./kyc.review');
const { kycSave } = require('./kyc.save');

// ---- /kyc
async function startKyc(ctx) {
  if (!kyc.configured()) {
    return ctx.sendTo(ctx.chatId, '⚠️ KYC não configurado no servidor (KYC_API_URL / KYC_API_USER / KYC_API_PASSWORD).');
  }
  const s = begin(ctx.chatId, 'kyc', 'front');
  return ask(ctx, '🪪 <b>Cadastro KYC</b>\n\nManda a foto da <b>frente</b> do documento (CPF, CI ou NIE).', [cancelRow(s)]);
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

async function kycPhoto(ctx, s, msg) {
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

async function kycRead(ctx, s) {
  s.step = 'reading';
  await ctx.sendTo(ctx.chatId, '🤖 Lendo o documento...');
  const ex = (await s.data.reading) || {};
  s.data.ia = ex.error ? { error: ex.error } : { corrections: ex.correcoes_ia || [] };
  const guess = ex.error ? null : guessType(ex);
  s.data.f = {
    nome: ex.nome || '',
    tipo: guess,
    numero: ex.documento || '',
    nascimento: ex.data_nascimento || '',
    endereco: ex.endereco || '',
    telefone: '',
    plataforma: 'WHATSAPP',
  };
  s.step = 'type';
  const head = ex.error
    ? `⚠️ A IA não conseguiu ler: ${esc(ex.error)}\nVocê vai poder digitar os dados.\n\n`
    : `✅ Lido${s.data.f.nome ? `: <b>${esc(s.data.f.nome)}</b>` : ''}.\n\n`;
  return ask(ctx, `${head}Que documento é?` + (guess ? ` <i>(a IA acha que é ${guess})</i>` : ''), [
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

module.exports = { startKyc, guessType, kycPhoto, kycButton };
