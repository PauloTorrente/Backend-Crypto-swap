// codigo do google authenticator pra confirmar pix (PIX_TOTP_SECRET ou PIX_TOTP_SECRETS=chat:segredo,...)
const crypto = require('crypto');

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP = 30;
const DIGITS = 6;

function base32Decode(s) {
  const clean = String(s || '').toUpperCase().replace(/[\s=-]/g, '');
  let bits = '';
  for (const ch of clean) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) throw new Error('segredo TOTP inválido (base32)');
    bits += v.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

function base32Encode(buf) {
  let bits = '';
  for (const b of buf) bits += b.toString(2).padStart(8, '0');
  let out = '';
  for (let i = 0; i < bits.length; i += 5) out += ALPHABET[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
  return out;
}

function codeAt(secret, counter) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const off = h[h.length - 1] & 0xf;
  const n = (h.readUInt32BE(off) & 0x7fffffff) % 10 ** DIGITS;
  return String(n).padStart(DIGITS, '0');
}

const SHARED = (process.env.PIX_TOTP_SECRET || '').trim();
const PER_CHAT = new Map(
  (process.env.PIX_TOTP_SECRETS || '')
    .split(',')
    .map((p) => p.trim().split(':'))
    .filter(([id, sec]) => id && sec)
    .map(([id, sec]) => [id.trim(), sec.trim()])
);

const secretFor = (chatId) => PER_CHAT.get(String(chatId)) || SHARED || null;
const enabled = () => Boolean(SHARED || PER_CHAT.size);

const lastUsed = new Map(); // pra nao deixar usar o mesmo codigo 2x

// 5 codigos errados seguidos trava o chat por 15 min, senao da pra ir chutando
const MAX_ERROS = 5;
const TRAVA_MS = 15 * 60000;
const erros = new Map(); // chat -> { n, ate }
const travado = (chatId, now = Date.now()) => Math.max(0, Math.ceil((((erros.get(String(chatId)) || {}).ate || 0) - now) / 60000)); // minutos que faltam

function errou(chatId, now) {
  const e = erros.get(String(chatId)) || { n: 0, ate: 0 };
  e.n += 1;
  if (e.n >= MAX_ERROS) Object.assign(e, { n: 0, ate: now + TRAVA_MS });
  erros.set(String(chatId), e);
  return false;
}

// aceita o codigo atual e o de 30s antes/depois caso o relogio do cel esteja meio errado
function verify(chatId, code, now = Date.now()) {
  const secret = secretFor(chatId);
  const c = String(code || '').replace(/\s/g, '');
  if (!secret || !/^\d{6}$/.test(c) || travado(chatId, now)) return false;
  const counter = Math.floor(now / 1000 / STEP);
  for (const k of [counter, counter - 1, counter + 1]) {
    const expected = Buffer.from(codeAt(secret, k));
    if (crypto.timingSafeEqual(expected, Buffer.from(c))) {
      if ((lastUsed.get(secret) ?? -1) >= k) return false; // ja usaram esse
      lastUsed.set(secret, k);
      erros.delete(String(chatId));
      return true;
    }
  }
  return errou(chatId, now);
}

const newSecret = () => base32Encode(crypto.randomBytes(20));

module.exports = { enabled, verify, travado, secretFor, codeAt, newSecret, base32Decode, base32Encode, STEP };
