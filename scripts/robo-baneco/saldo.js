// le o saldo de todas as contas que aparecem no inicio do app (so olha, nao abre nada)
const a = require('./adb');
const banco = require('./banco');

// cada cartao vem assim: "Bs1,234.56 / Ahorros / NOME / 1234567890"
function contas(nos) {
  const lista = [];
  for (const n of nos) {
    const linhas = n.desc.split('\n').map((x) => x.trim());
    const valor = linhas[0].match(/^(Bs|US\$|\$us|USD)\s*(-?[\d,]+\.\d{2})$/i);
    const numero = linhas.find((x) => /^\d{8,}$/.test(x));
    if (!valor || !numero || lista.some((c) => c.final === numero.slice(-4))) continue;
    lista.push({ nome: linhas[linhas.indexOf(numero) - 1] || 'Conta', final: numero.slice(-4), moeda: /^bs$/i.test(valor[1]) ? 'BOB' : 'USD', saldo: Number(valor[2].replace(/,/g, '')) });
  }
  return lista;
}

async function saldos() {
  await banco.inicio();
  const lista = contas(await a.esperar(/Hola/));
  if (!lista.length) throw new Error('não achei os saldos na tela inicial');
  return lista;
}

module.exports = { contas, saldos };
