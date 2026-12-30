// cartoes do /pix (confirmar e resultado)
const { escapeHtml, fmtMoney, clientOf } = require('./base');

const KEY_LABEL = { CPF: 'CPF', CNPJ: 'CNPJ', EMAIL: 'E-mail', PHONE: 'Celular', RANDOM: 'Aleatoria', QRCODE: 'Copia e cola' };

// quem recebe: nome do cliente, recebedor do copia e cola e a chave inteira
const destino = (o) => [
  ...(o.receiver_name ? [`➡️ Para: <b>${escapeHtml(o.receiver_name)}</b>${o.receiver_city ? ` (${escapeHtml(o.receiver_city)})` : ''}`] : []),
  `🔑 ${escapeHtml(KEY_LABEL[o.key_type] || o.key_type)}: <code>${escapeHtml(o.pix_key)}</code>`,
];

function pixConfirm(o, minutes) {
  return [
    `💸 <b>Confirmar Pix de ${fmtMoney(o.amount)}?</b>`,
    ...(clientOf(o) ? [`👤 ${escapeHtml(clientOf(o))}`] : []),
    ...destino(o),
    ...(o.description && o.description !== 'Pix via bot' ? [`📝 ${escapeHtml(o.description)}`] : []),
    `<i>Confira ${o.receiver_name ? 'o recebedor' : 'a chave'} e o valor. Expira em ${minutes} min.</i>`,
  ].join('\n');
}

// cartao de confirmar do /pix passo a passo, com o lucro se tiver bob
function pixWizardConfirm(o, r, keyCheck, minutes) {
  const br = (v, d = 2) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const x = [`💸 <b>Confirmar Pix?</b> · <b>${escapeHtml(clientOf(o) || 'sem cliente')}</b>`];
  x.push(r ? `<b>${fmtMoney(r.amount_received, 'BOB')}</b> ➜ <b>${fmtMoney(o.amount)}</b>` : `<b>- ${fmtMoney(o.amount)}</b>`);
  if (r) {
    x.push(`💱 ${br(r.amount_received / r.amount_delivered, 4)} · ${r.profit_usdt < 0 ? '📉 <b>PREJUÍZO' : '📈 Lucro <b>'} ${fmtMoney(Math.abs(r.profit_brl))}</b> (${br(r.margin * 100)}%)`.replace('<b> ', '<b>'));
  }
  x.push(...destino(o));
  if (keyCheck) x.push(keyCheck);
  x.push(`<i>${r ? '' : 'Só o Pix, sem registrar câmbio. '}Expira em ${minutes} min.</i>`);
  return x.join('\n');
}

const RESULT = {
  SENDING: ['⏳', 'enviando Pix...'],
  SENT: ['✅', 'Pix enviado'],
  FAILED: ['❌', 'Pix NÃO enviado'],
  CANCELED: ['🚫', 'Pix cancelado'],
  EXPIRED: ['⌛', 'confirmação expirada'],
};

// resultado do /pix, no lugar do cartao de confirmar
function pixResult(o, state, r = {}) {
  const [icone, titulo] = RESULT[state] || RESULT.FAILED;
  const e = escapeHtml;
  const x = [`${icone} <b>${e(clientOf(o) || o.receiver_name || 'Pix')}</b> · ${titulo}`];
  x.push(o.bob_amount ? `<b>${fmtMoney(o.bob_amount, 'BOB')}</b> ➜ <b>${fmtMoney(o.amount)}</b>` : `<b>- ${fmtMoney(o.amount)}</b>`);
  if (Number.isFinite(r.lucro)) x.push(`${r.lucro < 0 ? '📉 Prejuízo' : '📈 Lucro'} <b>${fmtMoney(Math.abs(r.lucro))}</b>`);
  x.push(`🔑 ${e(KEY_LABEL[o.key_type] || o.key_type)}: <code>${e(String(o.pix_key).slice(0, 80))}</code>`);
  if (r.errorMessage) x.push(`⚠️ ${e(r.errorMessage)}`);
  if (r.status === 'ANALYSIS') x.push('⚠️ Retido para análise: aprove no Internet Banking da GOWD (código por e-mail, prazo 24h).');
  return x.join('\n');
}

module.exports = { pixConfirm, pixWizardConfirm, pixResult };
