// cartoes do /pix (confirmar e resultado)
const { fmtMoney, fmtDate, linhaLucro, card, wrapPre } = require('./base');
const { STATUS_LABEL } = require('./gowd');

const KEY_LABEL = { CPF: 'CPF', CNPJ: 'CNPJ', EMAIL: 'E-mail', PHONE: 'Celular', RANDOM: 'Aleatoria', QRCODE: 'Copia e cola' };

const clientOf = (o) => {
  if (o.client_kind === 'DIRETO') return 'Transf. direta';
  if (!o.client_name) return null;
  if (o.client_kind === 'RAPIDO') return `Rapido · ${o.client_name}`;
  return o.client_kind === 'KYC' ? `${o.client_code} · ${o.client_name}` : `P2P · ${o.client_name}`;
};

const receiverRows = (o) => [
  ...(clientOf(o) ? [['Cliente', clientOf(o)]] : []),
  ...(o.receiver_name ? [['Para', o.receiver_name]] : []),
  ...(o.receiver_city ? [['Cidade', o.receiver_city]] : []),
];

function pixConfirm(o, minutes) {
  const art = card(
    ['>>> CONFIRMAR ENVIO PIX >>>'],
    [`- ${fmtMoney(o.amount)}`, '[ ?? ] AGUARDANDO OK'],
    [
      ...receiverRows(o),
      ['Chave', o.pix_key],
      ['Tipo', KEY_LABEL[o.key_type] || o.key_type],
      ['Descr.', o.description],
      ['Pedido', o.requested_by],
    ],
    [`expira em ${minutes} min`]
  );
  const tip = o.receiver_name
    ? 'Confira o recebedor e o valor (lidos do Pix copia e cola).'
    : 'Confira a chave e o valor. O nome do destinatário aparece no aviso da GOWD após o envio.';
  return wrapPre('💸 <b>Confirmar Pix?</b>', art, tip);
}

// cartao de confirmar do /pix passo a passo, com o lucro se tiver bob
function pixWizardConfirm(o, r, keyCheck, minutes) {
  const br = (v, d = 2) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const highlight = [`PIX - ${fmtMoney(o.amount)}`];
  const list = [
    ...receiverRows(o),
    ['Chave', o.pix_key],
    ['Tipo', KEY_LABEL[o.key_type] || o.key_type],
  ];
  if (r) {
    highlight.push(`BOB + Bs ${br(r.amount_received)}`);
    highlight.push(`LUCRO ${r.profit_usdt >= 0 ? '+' : '-'} R$ ${br(Math.abs(r.profit_brl))}`);
    list.push(
      ['Recebe', `Bs ${br(r.amount_received)}`],
      ['Entrega', `R$ ${br(r.amount_delivered)}`],
      ['Mercado', `R$ ${br(r.market_delivery)}`],
      ['Lucro', `${br(r.profit_usdt)} USDT`],
      ['Margem', `${br(r.margin * 100)}%`],
      ['Taxa', `${br(r.amount_received / r.amount_delivered, 4)} Bs/R$`]
    );
  }
  list.push(['Pedido', o.requested_by]);
  const art = card(['>>> CONFIRMAR PIX >>>'], highlight, list, [`expira em ${minutes} min`]);
  const notes = [keyCheck];
  if (r && r.profit_usdt < 0) notes.push('📉 <b>Atenção: esse câmbio dá PREJUÍZO.</b>');
  notes.push(r ? '📒 Ao enviar, o câmbio é registrado automaticamente.' : '<i>Sem câmbio: só o Pix, nada é registrado em câmbios.</i>');
  return wrapPre('💸 <b>Confirmar Pix?</b>', art, notes.filter(Boolean).join('\n'));
}

const RESULT = {
  SENDING: ['⏳ <b>Enviando Pix...</b>', '[ .. ] ENVIANDO'],
  SENT: ['✅ <b>Pix enviado para a GOWD</b>', '[ OK ] SOLICITADO'],
  FAILED: ['❌ <b>Pix NÃO enviado</b>', '[ !! ] FALHOU'],
  CANCELED: ['🚫 <b>Pix cancelado</b>', '[ XX ] CANCELADO'],
  EXPIRED: ['⌛ <b>Confirmação expirada</b>', '[ -- ] EXPIRADO'],
};

function pixResult(o, state, r = {}) {
  const [title, label] = RESULT[state] || RESULT.FAILED;
  const list = [
    ...receiverRows(o),
    ['Chave', o.pix_key],
    ['Tipo', KEY_LABEL[o.key_type] || o.key_type],
    ['Descr.', o.description],
  ];
  if (r.status) list.push(['GOWD', STATUS_LABEL[r.status] || r.status]);
  if (r.errorMessage) list.push(['Erro', r.errorMessage]);
  list.push(['Data', fmtDate()]);
  let extra = '';
  if (state === 'SENT') extra = 'O comprovante chega como aviso <b>PIX ENVIADO</b> quando a GOWD concluir.';
  if (r.status === 'ANALYSIS') extra = '⚠️ Retido para análise: aprove no Internet Banking da GOWD (código por e-mail, prazo 24h).';
  return wrapPre(title, card(['>>>   ENVIO PIX (BOT)   >>>'], [`- ${fmtMoney(o.amount)}`, label, ...linhaLucro(r.lucro)], list), extra);
}

// cambio BRL -> BOB fechado: os bolivianos sairam
function cambioFeito(c) {
  const list = [['Cliente', c.client], ['Recebeu', fmtMoney(c.amount_received, c.currency_received)], ['Margem', `${(c.margin * 100).toFixed(2).replace('.', ',')}%`], ['Data', fmtDate()]];
  return wrapPre(`📒 <b>Câmbio registrado #${c.id}</b>`, card(['>>>   CAMBIO  FEITO   >>>'], [`- ${fmtMoney(c.amount_delivered, c.currency_delivered)}`, ...linhaLucro(c.profit_brl)], list));
}

module.exports = { pixConfirm, pixWizardConfirm, pixResult, cambioFeito };
