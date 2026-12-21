// nota de um pix fora da gowd (enviado ou recebido): pede os valores, acha o lucro pela cotacao da hora e segue o fluxo normal
const fmt = require('../format');
const pix = require('../pix/parse');
const { begin, ask, cancelRow, esc } = require('../flow/session');
const { precoEm } = require('../taxa/historico');
const flow = () => require('./flow'); // tarde pra nao dar require circular

const TZ = 'America/Campo_Grande';
const dataTxt = (d) => d.toLocaleString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// lado: 'enviado' = nos mandamos o pix (cliente pagou em bob); 'recebido' = cliente mandou o pix (nos pagamos em bob)
function start(ctx, dia, lado = 'enviado') {
  const at = dia ? new Date(new Date(dia).getTime() + 12 * 3600000) : new Date();
  const s = begin(ctx.chatId, 'nota', 'av_pix', { orderId: null, cambioId: null, nome: '', keyDoc: null, at, dia, lado });
  const quando = dia ? ` de ${at.toLocaleDateString('pt-BR', { timeZone: TZ })}` : '';
  const titulo = lado === 'recebido' ? '📥 <b>Nota de Pix recebido</b> (cliente pagou em reais)' : '📝 <b>Nota avulsa</b> (Pix fora da GOWD)';
  return ask(ctx, `${titulo}${quando}\n\nQual foi o <b>valor do Pix</b> ${lado === 'recebido' ? 'recebido' : 'enviado'}, em reais?`, [cancelRow(s)]);
}

// "18:54" (no dia escolhido ou hoje) ou "18/12 18:54", hora de campo grande (utc-4)
function lerHora(text, dia) {
  const m = String(text).match(/(?:(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s+)?(\d{1,2})[:h](\d{2})/);
  if (!m || Number(m[4]) > 23 || Number(m[5]) > 59) return null;
  const base = new Date((dia ? new Date(dia).getTime() + 12 * 3600000 : Date.now()) - 4 * 3600000);
  const ano = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : base.getUTCFullYear();
  const mes = m[2] ? Number(m[2]) - 1 : base.getUTCMonth();
  const d = m[1] ? Number(m[1]) : base.getUTCDate();
  const t = new Date(Date.UTC(ano, mes, d, Number(m[4]) + 4, Number(m[5])));
  return t <= new Date() ? t : null;
}

// lucro em reais pela media do usdt na hora (mesma conta do registro de cambio)
function lucro(d, p) {
  const usdtBrl = d.amount / p.BRL;
  const usdtBob = d.bob / p.BOB;
  const usdt = d.lado === 'recebido' ? usdtBrl - usdtBob : usdtBob - usdtBrl;
  return Math.round(usdt * p.BRL * 100) / 100;
}

function pedirValor(ctx, s, extra = '') {
  s.step = 'valor'; // dai pra frente e o fluxo normal: valor, cpf, nome, confirmar
  return ask(ctx, `${extra}💸 Pix de <b>${esc(fmt.money(s.data.amount))}</b>.\nQual o <b>valor da nota</b> em reais (o lucro)?`, [cancelRow(s)]);
}

async function porHora(ctx, s, text) {
  const d = s.data;
  if (/^pula/i.test(text.trim())) return pedirValor(ctx, s);
  const t = lerHora(text, d.dia);
  if (!t) return ask(ctx, '❌ Não entendi a hora. Ex.: <code>18:54</code> ou <code>18/12 18:54</code> (ou <code>pula</code>)', [cancelRow(s)]);
  d.at = t;
  const p = await precoEm(t).catch(() => null);
  if (!p) return pedirValor(ctx, s, `⚠️ Sem cotação salva perto de ${esc(dataTxt(t))}.\n`);
  const l = lucro(d, p);
  const conta = `📊 ${esc(dataTxt(t))}: USDT R$ ${p.BRL.toFixed(4)} · Bs ${p.BOB.toFixed(4)}\nLucro do câmbio: <b>${esc(fmt.money(l))}</b>\n\n`;
  if (!(l > 0)) return pedirValor(ctx, s, `${conta}⚠️ Deu prejuízo, não tem lucro pra nota. Se mesmo assim for emitir:\n`);
  d.valor = l;
  await ctx.sendTo(ctx.chatId, conta.trim());
  return flow().askDoc(ctx, s);
}

async function texto(ctx, s, text) {
  const d = s.data;
  if (s.step === 'av_hora') return porHora(ctx, s, text);
  const v = pix.parseAmount(text);
  if (s.step === 'av_pix') {
    if (!(v > 0)) return ask(ctx, '❌ Valor inválido. Ex.: <code>29800</code>', [cancelRow(s)]);
    d.amount = v;
    s.step = 'av_bob';
    const q = d.lado === 'recebido' ? 'Quantos <b>bolivianos</b> nós entregamos por esse Pix?' : 'Quantos <b>bolivianos</b> o cliente pagou por esse Pix?';
    return ask(ctx, `${q} (manda <code>0</code> se não teve)`, [cancelRow(s)]);
  }
  if (!(v >= 0)) return ask(ctx, '❌ Valor inválido. Ex.: <code>41140</code> ou <code>0</code>', [cancelRow(s)]);
  d.bob = v > 0 ? v : null;
  if (!d.bob) return pedirValor(ctx, s);
  s.step = 'av_hora';
  return ask(ctx, '🕐 Que <b>horas</b> foi? Ex.: <code>18:54</code> ou <code>18/12 18:54</code>\nCalculo o lucro pela cotação daquela hora (ou <code>pula</code> pra digitar o valor).', [cancelRow(s)]);
}

module.exports = { start, texto };
