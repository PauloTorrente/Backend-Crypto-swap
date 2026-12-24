// tudo do /pix exportado junto
module.exports = {
  ...require('./parse'),
  ...require('./chave'),
  ...require('./orders'),
  ...require('./shortcut'),
  ...require('./send'),
  ...require('./code'),
  ...require('./cartao'),
};
