// junta todas as mensagens num lugar so
const base = require('./base');
const gowd = require('./gowd');
const pix = require('./pix');
const misc = require('./misc');
const daily = require('./daily');

module.exports = {
  ...gowd,
  ...pix,
  ...misc,
  ...daily,
  fmtDate: base.fmtDate,
  money: base.fmtMoney,
  escapeHtml: base.escapeHtml,
  recolhido: base.recolhido,
};
