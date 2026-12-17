// cliente da api do Banco Economico (cobro por QR em bolivianos)
// .env: BANECO_ENV (desa ou prd), BANECO_USER, BANECO_PASSWORD, BANECO_AES_KEY, BANECO_ACCOUNT
const crypto = require('crypto');

const ENV = (process.env.BANECO_ENV || 'desa').toLowerCase() === 'prd' ? 'prd' : 'desa';
const BASE = ENV === 'prd' ? 'https://apimkt.baneco.com.bo/ApiGateway/api' : 'https://apimktdesa.baneco.com.bo/ApiGateway/api';

let cached = null; // { token, exp }

const configured = () =>
  ['BANECO_USER', 'BANECO_PASSWORD', 'BANECO_AES_KEY', 'BANECO_ACCOUNT'].every((k) => Boolean(process.env[k]));

// aes-256-cbc com o iv na frente; cifra aqui pra chave nao viajar na url do /encrypt
function encrypt(text) {
  const iv = crypto.randomBytes(16);
  const c = crypto.createCipheriv('aes-256-cbc', Buffer.from(process.env.BANECO_AES_KEY), iv);
  return Buffer.concat([iv, c.update(String(text)), c.final()]).toString('base64');
}

async function request(method, path, { body, token } = {}) {
  const res = await fetch(`${BASE}/${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    ...(body && { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(20000),
  });
  const raw = await res.text();
  let json = null;
  try { json = JSON.parse(raw); } catch { /* resposta sem json */ }
  return { status: res.status, json };
}

// o banco responde 200 mesmo com erro, o que vale e o responseCode
function check(r, what) {
  if (r.status === 200 && r.json && r.json.responseCode === 0) return r.json;
  const detail = (r.json && r.json.message) || `HTTP ${r.status}`;
  throw new Error(`Banco Económico (${what}): ${String(detail).slice(0, 200)}`);
}

async function getToken() {
  if (cached && Date.now() < cached.exp - 60000) return cached.token;
  const body = { userName: process.env.BANECO_USER, password: encrypt(process.env.BANECO_PASSWORD) };
  const { token } = check(await request('POST', 'authentication/authenticate', { body }), 'login');
  const { exp } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
  cached = { token, exp: exp * 1000 };
  return token;
}

async function call(method, path, what, body) {
  if (!configured()) throw new Error('Banco Económico não configurado');
  let r = await request(method, path, { body, token: await getToken() });
  if (r.status === 401) { // token caiu antes da hora, pega outro
    cached = null;
    r = await request(method, path, { body, token: await getToken() });
  }
  return check(r, what);
}

// dueDate: yyyy-MM-dd. uso unico e valor fixo
async function generateQR({ transactionId, amount, description, dueDate }) {
  const r = await call('POST', 'qrsimple/generateQR', 'gerar QR', {
    transactionId,
    accountCredit: encrypt(process.env.BANECO_ACCOUNT),
    currency: 'BOB',
    amount: Number(Number(amount).toFixed(2)),
    description: String(description || '').slice(0, 60),
    dueDate,
    singleUse: true,
    modifyAmount: false,
  });
  return { qrId: r.qrId, png: Buffer.from(r.qrImage, 'base64') };
}

const cancelQR = (qrId) => call('DELETE', 'qrsimple/cancelQR', 'anular QR', { qrId });

// statusQrCode: 0 pendente, 1 pago, 9 anulado
async function statusQR(qrId) {
  const r = await call('GET', `qrsimple/v2/statusQR/${encodeURIComponent(qrId)}`, 'consultar QR');
  return { code: r.statusQrCode, payment: [].concat(r.payment || [])[0] || null };
}

// movimentos da conta num periodo (yyyy-MM-dd): entradas (C) e saidas (D) + saldo
async function queryMovements({ startDate, endDate }) {
  const r = await call('POST', 'accounts/queryMovements', 'consultar movimentos', {
    accountCode: encrypt(process.env.BANECO_ACCOUNT),
    startDate,
    endDate,
  });
  return { header: r.accountHeader || null, movs: [].concat(r.accountDetailList || []) };
}

module.exports = { ENV, configured, encrypt, generateQR, cancelQR, statusQR, queryMovements };
