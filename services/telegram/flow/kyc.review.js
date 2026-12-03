// mostra os dados lidos pra conferir e deixa corrigir
const fmt = require('../format');
const kyc = require('../kyc.client');
const { btn, cancelRow, ask, esc } = require('./session');

const DOC_TYPES = ['CPF', 'CI', 'NIE'];

const PLATAFORMAS = ['WHATSAPP', 'BYBIT', 'BINANCE', 'SITE'];

// transforma 01/02/1990 em 1990-02-01
function isoDate(v) {
  const t = String(v || '').trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}

async function kycReview(ctx, s) {
  s.step = 'review';
  const f = s.data.f;
  if (f.nome && s.data.dupesFor !== f.nome) {
    s.data.dupesFor = f.nome;
    try {
      s.data.dupes = ((await kyc.search(f.nome)) || []).slice(0, 3);
    } catch {
      s.data.dupes = [];
    }
  }
  const art = fmt.card(
    ['=== CADASTRO KYC ==='],
    null,
    [
      ['Nome', f.nome],
      ['Doc', f.tipo],
      ['Numero', f.numero],
      ['Nasc.', f.nascimento],
      ['Endereco', f.endereco],
      ['Telefone', f.telefone],
      ['Origem', f.plataforma],
      ['Fotos', s.data.back ? 'frente + verso' : 'so frente'],
    ],
    ['confira antes de salvar']
  );
  const extra = [];
  if (s.data.ia.corrections && s.data.ia.corrections.length) {
    extra.push('🤖 <b>A IA corrigiu o OCR:</b>\n' + s.data.ia.corrections.map((c) => `• ${esc(c)}`).join('\n'));
  }
  if (s.data.dupes && s.data.dupes.length) {
    extra.push(
      '⚠️ <b>Já existe no KYC com nome parecido:</b>\n' +
        s.data.dupes.map((c) => `• ${esc(c.codigo)} · ${esc(c.nome)}`).join('\n')
    );
  }
  extra.push(
    '✏️ Para corrigir, manda uma linha por campo:\n<code>nome: João Silva</code>\n<code>telefone: +591 70000000</code>\n' +
      '<i>Campos: nome, tipo, numero, nascimento, endereco, telefone, origem (WHATSAPP, BYBIT, BINANCE, SITE)</i>'
  );
  return ask(ctx, fmt.wrapPre('🪪 <b>Confere?</b>', art, extra.join('\n\n')), [
    [btn(s, '✅ Salvar no KYC', 'save')],
    cancelRow(s),
  ]);
}

const FIELD_ALIASES = {
  nome: 'nome', name: 'nome',
  tipo: 'tipo', doc: 'tipo',
  numero: 'numero', número: 'numero', documento: 'numero', num: 'numero',
  nascimento: 'nascimento', nasc: 'nascimento', data: 'nascimento',
  endereco: 'endereco', endereço: 'endereco',
  telefone: 'telefone', tel: 'telefone', fone: 'telefone', celular: 'telefone',
  origem: 'plataforma', plataforma: 'plataforma',
};

async function kycEdit(ctx, s, text) {
  const errors = [];
  let changed = 0;
  for (const raw of text.split('\n')) {
    const m = raw.match(/^\s*([a-zà-ú.]+)\s*[:=]\s*(.*)$/i);
    if (!m) { if (raw.trim()) errors.push(`“${raw.trim()}”: use campo: valor`); continue; }
    const field = FIELD_ALIASES[m[1].toLowerCase().replace('.', '')];
    let value = m[2].trim().slice(0, 255);
    if (!field) { errors.push(`campo “${m[1]}” não existe`); continue; }
    if (field === 'tipo') {
      value = value.toUpperCase();
      if (!DOC_TYPES.includes(value)) { errors.push('tipo deve ser CPF, CI ou NIE'); continue; }
    }
    if (field === 'plataforma') {
      value = value.toUpperCase();
      if (!PLATAFORMAS.includes(value)) { errors.push(`origem deve ser ${PLATAFORMAS.join(', ')}`); continue; }
    }
    if (field === 'nascimento' && value && !isoDate(value)) { errors.push('nascimento: use DD/MM/AAAA'); continue; }
    s.data.f[field] = value;
    changed += 1;
  }
  if (errors.length) await ctx.sendTo(ctx.chatId, '❌ ' + errors.map(esc).join('\n❌ '));
  if (changed) return kycReview(ctx, s);
}

module.exports = { DOC_TYPES, PLATAFORMAS, isoDate, kycReview, kycEdit };
