// le valor, chave pix e copia e cola
const brcode = require('../../pix.brcode');

// "1.500,00" vira 1500
function parseAmount(raw) {
  let s = String(raw || '').replace(/^R\$/i, '').trim();
  if (!/^[\d.,]+$/.test(s)) return NaN;
  if (/^[1-9]\d{0,2}(,\d{3})+(\.\d{1,2})?$/.test(s)) s = s.replace(/,/g, ''); // "1,500.00" do jeito boliviano
  else if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1 || /\.\d{3}$/.test(s)) s = s.replace(/\./g, '');
  const v = Number(s);
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : NaN;
}

// cambio tem ate 6 casas: "2,0772" ou "2.0772" (o parseAmount arredonda em 2)
const lerTaxa = (x) => (/^\d{1,3}([.,]\d{1,6})?$/.test(x.trim()) ? Number(x.trim().replace(',', '.')) : NaN);

function validCpf(d) {
  if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
  for (const len of [9, 10]) {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    if (((sum * 10) % 11) % 10 !== Number(d[len])) return false;
  }
  return true;
}

// descobre se a chave e cpf, email, celular etc
function parseKey(raw) {
  const k = String(raw || '').trim();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k)) return { key: k.toLowerCase(), type: 'RANDOM' };
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(k)) return { key: k.toLowerCase(), type: 'EMAIL' };
  const digits = k.replace(/\D/g, '');
  if (k.startsWith('+')) return digits.length >= 12 ? { key: `+${digits}`, type: 'PHONE' } : null;
  if (digits.length === 14 && !/[a-z]/i.test(k)) return { key: digits, type: 'CNPJ' };
  if (digits.length === 11) {
    if (validCpf(digits)) return { key: digits, type: 'CPF' };
    return { key: `+55${digits}`, type: 'PHONE' }; // celular com DDD
  }
  if (digits.length === 13 && digits.startsWith('55')) return { key: `+${digits}`, type: 'PHONE' };
  return null;
}

// le o copia e cola e devolve os campos do pedido
function parseCopiaECola(code) {
  const q = brcode.parse(code);
  if (!q.valid) return { error: `Pix copia e cola inválido: ${q.error}.` };
  return {
    q,
    fields: {
      pix_key: q.key || (q.url ? q.url.slice(0, 250) : 'copia e cola'),
      key_type: 'QRCODE',
      qrcode_data: code,
      receiver_name: q.name,
      receiver_city: q.city,
      amount: q.amount > 0 ? Math.round(q.amount * 100) / 100 : null,
      description: (q.dynamic ? 'Pix copia e cola (dinamico)' : 'Pix copia e cola') + (q.txid ? ` ${q.txid}` : ''),
    },
  };
}

module.exports = { parseAmount, lerTaxa, validCpf, parseKey, parseCopiaECola };
