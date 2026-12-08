// fala com a api da focus nfe (nfs-e padrao nacional), token vai no basic auth com senha vazia
const AMBIENTE = process.env.NFSE_AMBIENTE === 'producao' ? 'producao' : 'homologacao';
const BASE = AMBIENTE === 'producao' ? 'https://api.focusnfe.com.br' : 'https://homologacao.focusnfe.com.br';
const TOKEN = process.env.NFSE_TOKEN || '';

class NfseError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

// junta as mensagens de erro que a focus manda (mensagem solta ou lista de erros)
function errorText(body) {
  if (!body) return 'sem resposta';
  if (Array.isArray(body.erros) && body.erros.length) {
    return body.erros.map((e) => [e.codigo, e.mensagem, e.correcao && `(${e.correcao})`].filter(Boolean).join(' ')).join('\n');
  }
  return body.mensagem || body.codigo || JSON.stringify(body).slice(0, 300);
}

async function call(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${TOKEN}:`).toString('base64'),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { mensagem: text.slice(0, 300) }; }
  if (res.status === 401) throw new NfseError('token da Focus NFe inválido (NFSE_TOKEN)', 401, data);
  if (!res.ok) throw new NfseError(errorText(data), res.status, data);
  return data;
}

// manda o dps, a resposta vem como processando_autorizacao e depois tem que consultar
const emit = (ref, dps) => call('POST', `/v2/nfsen?ref=${encodeURIComponent(ref)}`, dps);
const consult = (ref) => call('GET', `/v2/nfsen/${encodeURIComponent(ref)}`);
const cancel = (ref, justificativa) => call('DELETE', `/v2/nfsen/${encodeURIComponent(ref)}`, { justificativa });

module.exports = { AMBIENTE, NfseError, errorText, emit, consult, cancel };
