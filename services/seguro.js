const crypto = require('crypto');

// compara segredo em tempo constante; segredo vazio nunca bate, assim env esquecida nao abre a porta
function iguais(a, b) {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return y.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}

// nome vindo de fora comecando com = viraria formula na planilha
const semFormula = (v) => (/^\s*[=+\-@]/.test(String(v ?? '')) ? `'${v}` : v);

const hmacSha256 = (segredo, corpo) => crypto.createHmac('sha256', segredo).update(corpo || '').digest();

module.exports = { iguais, semFormula, hmacSha256 };
