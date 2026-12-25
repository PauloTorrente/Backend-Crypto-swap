// acha a chave pix no meio do texto que o cliente mandou (nome, banco, cpf...)
const { parseKey, validCpf } = require('./parse');

const so = (x) => x.replace(/\D/g, '');

function validCnpj(d) {
  if (!/^\d{14}$/.test(d) || /^(\d)\1{13}$/.test(d)) return false;
  return [12, 13].every((n) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(d[i]) * (((n - 1 - i) % 8) + 2);
    return Number(d[n]) === (soma % 11 < 2 ? 0 : 11 - (soma % 11));
  });
}

// cada um tira do texto o que achou, pro proximo nao ler o mesmo numero de outro jeito
const BUSCAS = [
  [/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, (x) => parseKey(x)],
  [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, (x) => parseKey(x)],
  [/(?<!\d)\d{2}[. ]?\d{3}[. ]?\d{3}[/ ]?\d{4}[- ]?\d{2}(?!\d)/g, (x) => validCnpj(so(x)) && { key: so(x), type: 'CNPJ' }],
  [/(?<!\d)\d{3}[. ]?\d{3}[. ]?\d{3}[- ]?\d{2}(?!\d)/g, (x) => validCpf(so(x)) && { key: so(x), type: 'CPF' }],
  // escrito "cpf" mas com digito errado: nao pode virar telefone de outra pessoa
  [/cpf\D{0,12}\d{3}[. ]?\d{3}[. ]?\d{3}[- ]?\d{2}(?!\d)/gi, () => ({ ruim: true })],
  [/(?<!\d)(\+?55[ .-]*)?\(?0?[1-9]\d\)?[ .-]*9[ .-]?\d{4}[ .-]?\d{4}(?!\d)/g, (x) => ({ key: `+55${so(x).slice(-11)}`, type: 'PHONE' })],
  [/\+(?!55)\d[\d ().-]{9,}\d/g, (x) => parseKey(x.trim())],
];

// lista sem repetir; mais de uma = quem mandou o pix escolhe
function acharChaves(texto) {
  let resto = String(texto || '');
  const achadas = new Map();
  for (const [re, ler] of BUSCAS) {
    resto = resto.replace(re, (x) => {
      const k = ler(x);
      if (!k) return x;
      if (!k.ruim) achadas.set(k.key, k);
      return ' | ';
    });
  }
  if (achadas.size) return [...achadas.values()];
  const k = /[a-zà-ú]/i.test(texto) ? null : parseKey(texto); // so numero: le como sempre leu
  return k ? [k] : [];
}

// chave e dado pessoal: no log so aparece o final
const mascarar = (k) => `•••${String(k || '').slice(-4)}`;

module.exports = { acharChaves, mascarar };
