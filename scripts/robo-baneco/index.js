// robo que paga os bolivianos dos pedidos do whatsapp pelo app do Banco Economico no celular. Rodar: npm run robo
require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
const { randomUUID } = require('crypto');
const a = require('./adb');
const banco = require('./banco');
const login = require('./login');
const { saldos } = require('./saldo');

const URL = (process.env.ROBO_URL || 'https://backend-crypto-swap.onrender.com').replace(/\/$/, '');
const TOKEN = process.env.ROBO_TOKEN;
const LOG = process.env.ROBO_LOG || 'C:/DonJuan/tools/robo-baneco.log';
// mostra na janela e guarda no arquivo, pra ver depois o que aconteceu
function log(...x) {
  const linha = `${new Date().toLocaleString('pt-BR')} ${x.join(' ')}`;
  console.log(linha);
  require('fs').appendFile(LOG, `${linha}\n`, () => {});
}

async function api(metodo, caminho, corpo) {
  const pedir = () => fetch(`${URL}/api/robo${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(60000),
  });
  const res = await pedir().catch(async (err) => {
    if (err.name === 'TimeoutError') throw err;
    await a.espera(2000); // internet piscou: tenta mais uma vez antes de reclamar
    return pedir().catch((e) => { throw new Error(`${e.message} (${(e.cause && e.cause.code) || 'sem detalhe'})`); });
  });
  if (!res.ok) throw new Error(`servidor ${res.status} em ${caminho}`);
  return (await res.json()).r;
}
const alerta = (texto) => api('POST', '/alerta', { texto }).catch((err) => log('⚠️ alerta:', err.message));

async function umPedido(p) {
  if (!(await api('POST', `/${p.id}/pegar`, { chave: randomUUID() }))) return log(`#${p.id} já foi pego`);
  log(`#${p.id}: pagando Bs ${p.bob.toFixed(2)}`);
  return tentar(p, 1);
}

// ja pagou: insiste em avisar o servidor; se nao der vira incerto, nunca "nao pagou"
async function avisarPago(p, r) {
  for (let i = 1; ; i++) {
    try { return await api('POST', `/${p.id}/pago`, r); } catch (err) {
      log(`#${p.id}: ⚠️ pagou mas o servidor não respondeu (${i}/5): ${err.message}`);
      if (i >= 5) throw new banco.Incerto(`PAGOU (trx ${r.transacao}) mas o servidor não registrou`);
      await a.espera(15000);
    }
  }
}

// sem esse aviso o pedido fica preso em "pagando"
async function avisarFalha(p, r) {
  for (let i = 1; i <= 5; i++) {
    try { return await api('POST', `/${p.id}/falhou`, r); } catch (err) { log(`#${p.id}: ⚠️ não consegui avisar a falha (${i}/5): ${err.message}`); }
    await a.espera(15000);
  }
  return null;
}

async function tentar(p, vez) {
  try {
    const envio = banco.mandarQr(p.id, p.qr); // a foto vai pro celular enquanto le o saldo
    envio.catch(() => {}); // se falhar aparece no pagarQr
    const s = await banco.saldo();
    if (s !== null && s < p.bob) {
      await alerta(`Saldo da DON JUAN (Bs ${s.toFixed(2)}) não dá para o pedido #${p.id} (Bs ${p.bob.toFixed(2)}). Coloque saldo e toque em "🤖 Robô pagar".`);
      throw new banco.Seguro(`sem saldo (Bs ${s.toFixed(2)})`);
    }
    const r = await banco.pagarQr({ ...p, envio });
    log(`#${p.id}: ✅ pago, trx ${r.transacao}`);
    await avisarPago(p, r);
  } catch (err) {
    const incerto = err instanceof banco.Incerto;
    // caiu a sessao antes de confirmar: nada saiu, entra de novo e tenta mais 1 vez
    if (!incerto && vez === 1 && /deslogou/.test(err.message) && (await reentrar())) { log(`#${p.id}: sessão caiu, entrei de novo, tentando outra vez`); return tentar(p, 2); }
    log(`#${p.id}: ${incerto ? '🚨 INCERTO' : '❌ não pagou'}: ${err.message}`);
    await avisarFalha(p, { motivo: err.message, incerto });
    if (/deslogou/.test(err.message)) await alerta('O app do banco deslogou. Entre no celular (código e clave) para o robô voltar a pagar.');
  }
}

// caiu no login: entra sozinho com a clave salva; avisa uma vez se nao der
let avisou = '';
async function reentrar(renovar) {
  const r = await login.entrar(renovar).catch((err) => err.message);
  if (r === true) { if (avisou) log('🔑 entrou de novo no app'); avisou = ''; return true; }
  if (r !== avisou && !/há pouco/.test(r)) { avisou = r; log('🔑', r); await alerta(`O app do banco deslogou: ${r}.`); }
  return false;
}

// app na frente e login novo; false = nao deu pra entrar
async function pronto() {
  if (!(await banco.naFrente())) { await banco.abrir(); await a.espera(5000); }
  const renovar = login.velho(); // token novo antes de pagar
  return !(renovar || !(await banco.logado())) || reentrar(renovar);
}

// alguem mandou /saldo no telegram
async function lerSaldo() {
  let r;
  try { r = (await pronto()) ? { contas: await saldos() } : { erro: 'não consegui entrar no app do banco' }; } catch (err) { r = { erro: err.message }; }
  await api('POST', '/saldo', r);
  log(r.erro ? `💳 saldo: ❌ ${r.erro}` : '💳 saldo enviado');
}

let toque = 0;
async function ciclo() {
  if (Date.now() - toque > 120000) { // mesmo com o servidor fora
    toque = Date.now();
    if (await banco.naFrente().catch(() => false) && !(await banco.logado().catch(() => true))) await reentrar();
    await banco.manterVivo().catch(() => {});
  }
  const p = await api('GET', '/proximo');
  if (p) {
    return (await pronto()) ? umPedido(p) : null;
  }
  if (await api('GET', '/saldo').catch(() => false)) return lerSaldo(); // pagamento sempre vem antes
  // cliente prestes a pagar: ja deixa o login novo pronto
  if (login.velho() && (await api('GET', '/preparar').catch(() => false))) await reentrar(true);
  return null;
}

(async () => {
  if (!TOKEN) { console.error('Falta ROBO_TOKEN no .env'); process.exit(1); }
  await a.adb(['get-state']).catch(() => { console.error('Celular não conectado no adb'); process.exit(1); });
  log(`🤖 robô do Banco Económico ligado (${URL})`);
  for (;;) {
    try { await ciclo(); } catch (err) {
      log('⚠️', err.message);
      if (/^adb/.test(err.message)) await alerta('Tem pedido na fila e não consigo falar com o celular do banco. Confira o Wi-Fi e a depuração sem fio.');
    }
    await a.espera(5000);
  }
})();
