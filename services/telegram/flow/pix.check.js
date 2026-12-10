// confere se a chave pix bate com o cliente
const { esc } = require('./session');

const KEY_LABEL = { CPF: 'CPF', CNPJ: 'CNPJ', EMAIL: 'E-mail', PHONE: 'Celular', RANDOM: 'Aleatória' };

// o kyc manda o codigo como 117.0, mostra so 117 (no banco continua igual)
const showCode = (codigo) => String(codigo ?? '').replace(/\.0+$/, '');
const clientLabel = (c) => (c.kind === 'KYC' ? `${showCode(c.codigo)} · ${String(c.nome).replace(/\s+/g, " ")}` : c.kind === 'DIRETO' ? c.nome : c.kind === 'RAPIDO' ? `Rápido · ${c.nome}` : `P2P · ${c.nome}`);

// compara o cpf mascarado do kyc com a chave (so os digitos que aparecem)
function maskedCpfMatches(masked, digits) {
  const m = String(masked || '').replace(/[^\d*]/g, '');
  if (m.length !== 11 || !/\d/.test(m)) return null;
  for (let i = 0; i < 11; i++) if (m[i] !== '*' && m[i] !== digits[i]) return false;
  return true;
}

function keyCheck(s) {
  const f = s.data.fields;
  const c = s.data.client;
  if (f.key_type === 'QRCODE') {
    return f.receiver_name
      ? `✅ Copia e cola para <b>${esc(f.receiver_name)}</b>`
      : '⚠️ Copia e cola sem o nome do recebedor: confira com o cliente.';
  }
  if (c.kind === 'DIRETO') {
    return s.data.keys.some((k) => k.key === f.pix_key)
      ? '✅ Chave já usada antes em transferência direta.'
      : '⚠️ <b>Chave nova</b>: confira o destino antes de enviar.';
  }
  if (s.data.keys.some((k) => k.key === f.pix_key)) return '✅ Chave já usada antes com esse cliente.';
  if (f.key_type === 'CPF' && c.numero) {
    const m = maskedCpfMatches(c.numero, f.pix_key);
    if (m === true) return '✅ CPF da chave bate com o cadastro do KYC.';
    if (m === false) return '⚠️ CPF da chave é <b>diferente</b> do CPF do cadastro no KYC.';
  }
  return '⚠️ <b>Chave nova</b> para esse cliente: confirme com ele antes de enviar.';
}

module.exports = {
  showCode, KEY_LABEL, clientLabel, maskedCpfMatches, keyCheck };
