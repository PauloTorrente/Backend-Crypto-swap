// monta o dps (pedido da nota) com o que ta configurado no .env, o que depende do contador fica tudo aqui
const { AMBIENTE } = require('./focus');

const env = (k) => String(process.env[k] || '').trim();
const digits = (v) => String(v || '').replace(/\D/g, '');

// o que o contador tem que definir antes de emitir
const REQUIRED = {
  NFSE_TOKEN: 'token da empresa na Focus NFe',
  NFSE_CNPJ: 'CNPJ da empresa (prestador)',
  NFSE_MUNICIPIO: 'código IBGE do município (7 dígitos)',
  NFSE_SIMPLES: 'opção do Simples: 1=não optante, 2=MEI, 3=ME/EPP',
  NFSE_CODIGO_SERVICO: 'código de tributação nacional do ISS (6 dígitos)',
  NFSE_BASE: 'valor da nota: lucro ou total',
  NFSE_DESCRICAO: 'texto da nota, ex: Operação {data} - {cliente}',
};

const missing = () => Object.keys(REQUIRED).filter((k) => !env(k));
const configured = () => missing().length === 0;
const base = () => (env('NFSE_BASE').toLowerCase() === 'total' ? 'total' : 'lucro');

// campos extras em json pro que o contador pedir (ex: ibs/cbs), entra por cima do resto
function extra() {
  if (!env('NFSE_EXTRA_JSON')) return {};
  try { return JSON.parse(env('NFSE_EXTRA_JSON')); } catch { throw new Error('NFSE_EXTRA_JSON não é um JSON válido'); }
}

// data/hora de campo grande no formato que a focus pede (2026-12-05T14:30:00-0400)
function localStamp(at = new Date()) {
  const l = new Date(at.getTime() - 4 * 3600000).toISOString().slice(0, 19);
  return { emissao: `${l}-0400`, competencia: l.slice(0, 10) };
}

// troca {cliente} {valor} {bob} {data} {pix} no texto da nota
function descricao(d) {
  const fill = { cliente: d.nome, valor: d.valorTxt, bob: d.bobTxt || '-', data: d.dataTxt, pix: d.pixTxt };
  return env('NFSE_DESCRICAO').replace(/\{(\w+)\}/g, (m, k) => (k in fill ? fill[k] : m)).slice(0, 1000);
}

function buildDps({ numero, doc, nome, email, valor, texto }) {
  const t = localStamp();
  const tomador = doc.length === 14 ? { cnpj_tomador: doc } : { cpf_tomador: doc };
  const dps = {
    data_emissao: t.emissao,
    data_competencia: t.competencia,
    serie_dps: Number(env('NFSE_SERIE') || 1),
    numero_dps: numero,
    emitente_dps: 1,
    finalidade_emissao: 0,
    codigo_municipio_emissora: env('NFSE_MUNICIPIO'),
    cnpj_prestador: digits(env('NFSE_CNPJ')),
    ...(env('NFSE_INSCRICAO_MUNICIPAL') && { inscricao_municipal_prestador: env('NFSE_INSCRICAO_MUNICIPAL') }),
    codigo_opcao_simples_nacional: Number(env('NFSE_SIMPLES')),
    ...(env('NFSE_REGIME_SIMPLES') && { regime_tributario_simples_nacional: Number(env('NFSE_REGIME_SIMPLES')) }),
    regime_especial_tributacao: Number(env('NFSE_REGIME_ESPECIAL') || 0),
    ...tomador,
    razao_social_tomador: nome.slice(0, 150),
    ...(email && { email_tomador: email }),
    consumidor_final: doc.length === 11 ? 1 : 0,
    indicador_destinatario: 0,
    codigo_municipio_prestacao: env('NFSE_MUNICIPIO'),
    codigo_tributacao_nacional_iss: env('NFSE_CODIGO_SERVICO'),
    ...(env('NFSE_CODIGO_MUNICIPAL') && { codigo_tributacao_municipal_iss: env('NFSE_CODIGO_MUNICIPAL') }),
    ...(env('NFSE_NBS') && { codigo_nbs: env('NFSE_NBS') }),
    descricao_servico: texto,
    valor_servico: Math.round(valor * 100) / 100,
    tributacao_iss: Number(env('NFSE_TRIBUTACAO_ISS') || 1),
    tipo_retencao_iss: 1,
    ...(env('NFSE_ALIQUOTA') && { percentual_aliquota_relativa_municipio: Number(env('NFSE_ALIQUOTA').replace(',', '.')) }),
  };
  return { ...dps, ...extra() };
}

module.exports = { AMBIENTE, REQUIRED, missing, configured, base, descricao, buildDps, localStamp, digits };
