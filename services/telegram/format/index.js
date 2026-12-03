// junta todas as mensagens num lugar so
const base = require('./base');
const gowd = require('./gowd');
const pix = require('./pix');
const misc = require('./misc');

module.exports = {
  ...gowd,
  ...pix,
  ...misc,
  card: base.card,
  wrapPre: base.wrapPre,
  fmtDate: base.fmtDate,
  money: base.fmtMoney,
  escapeHtml: base.escapeHtml,
};
