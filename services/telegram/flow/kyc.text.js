// texto livre do cadastro: usa a IA se tiver chave, senao tenta adivinhar na mao
const ai = require('../kyc.ai');

const FIELDS = ['nome', 'tipo', 'numero', 'nascimento', 'endereco', 'telefone', 'plataforma', 'obs'];
const DOC_WORDS = { CPF: 'CPF', CI: 'CI', NIE: 'NIE', DNI: 'NIE', RNE: 'NIE', PASAPORTE: 'NIE', PASSAPORTE: 'NIE' };

// sem ia: cada linha/pedaco vira o campo que parece
function guessFields(text) {
  const f = {};
  const obs = [];
  let last = null;
  for (const raw of text.split(/[\n,;]+/)) {
    // tira o rotulo tipo "telefone +34..." e deixa so o valor
    const part = raw.trim().replace(/^(telefone|tel|fone|celular|cel|nascimento|nasc|nascido em|endere[cç]o|end)\b[:.\s]*/i, '');
    if (!part) continue;
    const prev = last;
    last = null;
    const doc = part.match(/^(cpf|ci|nie|dni|rne|pass?aporte)\b[\s:.#nº°-]*([\w.\-/ ]+)$/i);
    const date = part.match(/^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}$/);
    if (doc) {
      f.tipo = DOC_WORDS[doc[1].toUpperCase()];
      f.numero = doc[2].trim();
    } else if (date || /^(19|20)\d{2}$/.test(part)) {
      f.nascimento = part;
    } else if (/^\+?[\d\s()-]{8,}$/.test(part)) {
      f.telefone = part;
    } else if (/^(whats(app)?|bybit|binance|site)$/i.test(part)) {
      f.plataforma = /^whats/i.test(part) ? 'WHATSAPP' : part.toUpperCase();
    } else if (/^(masculino|feminino|homem|mulher|m|f)$/i.test(part)) {
      obs.push(part.toLowerCase());
    } else if (/^(\d{3}\.?\d{3}\.?\d{3}-?\d{2}|[XYZ]\d{7}[A-Z]|\d{8}[A-Z])$/i.test(part)) {
      f.numero = part; // numero solto sem dizer o tipo
    } else if (/^(rua|r\.|av|avenida|calle|c\/|travessa|alameda|barrio)\b/i.test(part) || /\d/.test(part) ||
      (prev === 'endereco' && /^[a-zà-ú' ]+$/i.test(part))) {
      f.endereco = f.endereco ? `${f.endereco}, ${part}` : part; // cidade logo depois da rua entra junto
      last = 'endereco';
    } else if (!f.nome && /^[a-zà-ú' ]+$/i.test(part) && part.split(/\s+/).length >= 2) {
      f.nome = part.replace(/\s+/g, ' ');
    } else {
      obs.push(part);
    }
  }
  if (obs.length) f.obs = obs.join(', ');
  return f;
}

// devolve so os campos preenchidos + se foi a ia ou o chute
async function readFreeText(text, files = []) {
  if (ai.configured()) {
    try {
      const f = await ai.readKyc({ text, files });
      return { fields: Object.fromEntries(Object.entries(f).filter(([, v]) => v)), by: 'ia' };
    } catch (err) {
      console.error('IA texto livre falhou:', err.message);
    }
  }
  return { fields: guessFields(text), by: 'chute' };
}

// joga os campos lidos em cima do cadastro, o vazio nao apaga nada
const merge = (f, fields) => FIELDS.forEach((k) => fields[k] && (f[k] = String(fields[k]).trim().slice(0, 255)));

module.exports = { guessFields, readFreeText, merge };
