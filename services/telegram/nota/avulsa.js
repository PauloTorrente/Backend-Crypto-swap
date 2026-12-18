// nota de um pix que nao saiu pela gowd: pede os valores na mao e segue o fluxo normal da nota
const fmt = require('../format');
const pix = require('../pix/parse');
const { begin, ask, cancelRow, esc } = require('../flow/session');

// dia = inicio do dia escolhido no /nota 05/12 (meio-dia pra nao virar o dia no fuso)
function start(ctx, dia) {
  const at = dia ? new Date(new Date(dia).getTime() + 12 * 3600000) : new Date();
  const s = begin(ctx.chatId, 'nota', 'av_pix', { orderId: null, cambioId: null, nome: '', keyDoc: null, at });
  const quando = dia ? ` de ${at.toLocaleDateString('pt-BR', { timeZone: 'America/Campo_Grande' })}` : '';
  return ask(ctx, `📝 <b>Nota avulsa</b>${quando} (Pix fora da GOWD)\n\nQual foi o <b>valor do Pix</b> enviado, em reais?`, [cancelRow(s)]);
}

async function texto(ctx, s, text) {
  const v = pix.parseAmount(text);
  if (s.step === 'av_pix') {
    if (!(v > 0)) return ask(ctx, '❌ Valor inválido. Ex.: <code>29800</code>', [cancelRow(s)]);
    s.data.amount = v;
    s.step = 'av_bob';
    return ask(ctx, 'Quantos <b>bolivianos</b> o cliente pagou por esse Pix? (manda <code>0</code> se não teve)', [cancelRow(s)]);
  }
  if (!(v >= 0)) return ask(ctx, '❌ Valor inválido. Ex.: <code>63028,76</code> ou <code>0</code>', [cancelRow(s)]);
  s.data.bob = v > 0 ? v : null;
  s.step = 'valor'; // dai pra frente e o fluxo normal: valor, cpf, nome, confirmar
  return ask(ctx, `💸 Pix de <b>${esc(fmt.money(s.data.amount))}</b>.\nQual o <b>valor da nota</b> em reais (o lucro)?`, [cancelRow(s)]);
}

module.exports = { start, texto };
