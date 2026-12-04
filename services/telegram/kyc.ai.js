// le os dados do cliente com o claude: texto livre ("Julia Ortega, 1977, DNI 123") e/ou foto do documento
const Anthropic = require('@anthropic-ai/sdk').default;

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';
const FALLBACK_OK = ['claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5', 'claude-fable-5-2', 'claude-fable-5-1'];
let client = null;

const configured = () => Boolean(process.env.ANTHROPIC_API_KEY);

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['nome', 'tipo', 'numero', 'nascimento', 'endereco', 'telefone', 'plataforma', 'obs'],
  properties: {
    nome: { type: 'string' },
    tipo: { type: 'string', enum: ['CPF', 'CI', 'NIE', ''] },
    numero: { type: 'string' },
    nascimento: { type: 'string' },
    endereco: { type: 'string' },
    telefone: { type: 'string' },
    plataforma: { type: 'string', enum: ['WHATSAPP', 'BYBIT', 'BINANCE', 'SITE', ''] },
    obs: { type: 'string' },
  },
};

const PROMPT = `Você preenche o cadastro KYC de um cliente de câmbio a partir do que vier: texto livre digitado e/ou foto de documento.
Regras:
- nome: nome completo como no documento, sem apelidos.
- tipo: CPF (Brasil), CI (cédula Bolívia) ou NIE. DNI ou NIE da Espanha e qualquer outro documento estrangeiro = NIE.
- numero: o número do documento como está escrito (ex: 60328386F, 123.456.789-09).
- nascimento: DD/MM/AAAA. Se só tiver o ano, coloque só o ano (ex: 1977).
- telefone com DDI se tiver. plataforma só se for citada (WhatsApp, Bybit, Binance, site).
- obs: o que sobrar e for útil (sexo, nacionalidade, validade), curto.
- Campo que não aparece fica "". Nunca invente dados.`;

// monta o bloco da foto: pdf vai como document, resto como image
function fileBlock(file) {
  const data = file.buffer.toString('base64');
  if (/pdf/i.test(file.mime)) return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } };
  const mime = /png/i.test(file.mime) ? 'image/png' : /webp/i.test(file.mime) ? 'image/webp' : 'image/jpeg';
  return { type: 'image', source: { type: 'base64', media_type: mime, data } };
}

async function readKyc({ text = '', files = [] }) {
  if (!configured()) throw new Error('IA não configurada (ANTHROPIC_API_KEY)');
  client = client || new Anthropic({ timeout: 90000 });
  const content = files.filter(Boolean).map(fileBlock);
  content.push({ type: 'text', text: text ? `Texto digitado:\n${text}` : 'Leia o documento das imagens.' });
  const req = {
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: PROMPT,
    messages: [{ role: 'user', content }],
  };
  // se o modelo recusar, o proprio servidor tenta outro modelo
  const res = FALLBACK_OK.includes(MODEL)
    ? await client.beta.messages.create({ ...req, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
    : await client.messages.create(req);
  if (res.stop_reason === 'refusal') throw new Error('a IA recusou ler esse documento');
  const out = res.content.find((b) => b.type === 'text');
  if (!out) throw new Error('a IA não respondeu nada');
  return JSON.parse(out.text);
}

module.exports = { configured, readKyc };
