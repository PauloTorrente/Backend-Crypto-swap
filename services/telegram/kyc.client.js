// fala com a api do KYC (java), faz login e usa o token igual o site faz
const BASE = (process.env.KYC_API_URL || '').replace(/\/$/, '');
const USER = process.env.KYC_API_USER || '';
const PASSWORD = process.env.KYC_API_PASSWORD || '';
const TIMEOUT_MS = 90000; // o render demora pra acordar as vezes

let token = null;
let tokenExp = 0;

const configured = () => Boolean(BASE && USER && PASSWORD);

// o render desliga o kyc quando fica parado, esse ping acorda ele antes de precisar
let wakingAt = 0;
function wake() {
  if (!BASE || Date.now() - wakingAt < 60000) return;
  wakingAt = Date.now();
  fetch(`${BASE}/`, { signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => {});
}

// se der timeout e porque o kyc tava dormindo
const isTimeout = (err) => err && (err.name === 'TimeoutError' || err.name === 'AbortError');
const SLEEPY = '⏳ O KYC estava desligado e ainda está acordando (o Render demora ~1-2 min). Manda de novo daqui a pouco.';

class KycError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function login() {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: USER, password: PASSWORD }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new KycError(`login no KYC falhou (HTTP ${res.status})`, res.status);
  token = (await res.json()).token;
  tokenExp = Date.now() + 15 * 60000; // usa o token so 15 min e faz login de novo (nao fica chave velha na memoria)
  return token;
}

async function call(method, path, opts = {}, retry = true) {
  try {
    return await rawCall(method, path, opts, retry);
  } catch (err) {
    if (isTimeout(err)) throw new KycError(SLEEPY);
    throw err;
  }
}

async function rawCall(method, path, { json, form } = {}, retry = true) {
  if (!configured()) throw new KycError('KYC não configurado (KYC_API_URL / KYC_API_USER / KYC_API_PASSWORD)');
  if (!token || Date.now() > tokenExp) await login();
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(json && { 'Content-Type': 'application/json' }),
    },
    body: json ? JSON.stringify(json) : form,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 401 && retry) {
    token = null;
    return rawCall(method, path, { json, form }, false);
  }
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok) {
    const msg = (body && (body.error || body.message)) || String(text).slice(0, 200);
    throw new KycError(`KYC HTTP ${res.status}: ${msg}`, res.status);
  }
  return body;
}

const fileForm = (fields, buffer, mime, filename) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append('arquivo', new Blob([buffer], { type: mime }), filename);
  return form;
};

// opcional: KYC_KEEPALIVE_MIN=10 deixa o kyc acordado das 7h a meia-noite (horario de campo grande)
const KEEP_MIN = Number(process.env.KYC_KEEPALIVE_MIN || 0);
if (KEEP_MIN > 0 && BASE) {
  setInterval(() => {
    const h = (new Date().getUTCHours() + 20) % 24; // utc-4
    if (h >= 7) wake();
  }, KEEP_MIN * 60000).unref();
}

module.exports = {
  configured,
  wake,
  KycError,
  search: (term) => call('GET', `/api/kyc/clientes?search=${encodeURIComponent(term)}`),
  get: (id) => call('GET', `/api/kyc/clientes/${id}`),
  create: (body) => call('POST', '/api/kyc/clientes', { json: body }),
  // tipo tem que ser CPF_FRENTE, CPF_VERSO etc
  uploadDocument: (clienteId, tipo, buffer, mime, filename) =>
    call('POST', `/api/kyc/clientes/${clienteId}/documentos`, { form: fileForm({ tipo }, buffer, mime, filename) }),
  // so le o documento com a IA, nao salva nada
  extractPreview: (buffer, mime, filename) =>
    call('POST', '/api/kyc/documentos/extrair-preview', { form: fileForm({}, buffer, mime, filename) }),
};
