// comprovante de ordem USDT pelo bot: /comprovante manda a planilha e escolhe a ordem
const { start, compFile, compText, compButton } = require('./flow');

module.exports = { comando: (ctx) => start(ctx), compFile, compText, compButton };
