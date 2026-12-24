// robo que paga os bolivianos dos pedidos do whatsapp pelo app do Banco Economico no celular. Rodar: npm run robo
require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
const a = require('./adb');
const banco = require('./banco');
const login = require('./login');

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
  const res = await fetch(`${URL}/api/robo${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(`servidor ${res.status} em ${caminho}`);
  return (await res.json()).r;
}
const alerta = (texto) => api('POST', '/alerta', { texto }).catch((err) => log('⚠️ alerta:', err.message));

async function umPedido(p) {
  if (!(await api('POST', `/${p.id}/pegar`))) return log(`#${p.id} já foi pego`);
  log(`#${p.id}: pagando Bs ${p.bob.toFixed(2)}`);
  return tentar(p, 1);
}

async function tentar(p, vez) {
  try {
    const s = await banco.saldo();
    if (s !== null && s < p.bob) {
      await alerta(`Saldo da DON JUAN (Bs ${s.toFixed(2)}) não dá para o pedido #${p.id} (Bs ${p.bob.toFixed(2)}). Coloque saldo e toque em "🤖 Robô pagar".`);
      throw new banco.Seguro(`sem saldo (Bs ${s.toFixed(2)})`);
    }
    const r = await banco.pagarQr(p);
    log(`#${p.id}: ✅ pago, trx ${r.transacao}`);
    await api('POST', `/${p.id}/pago`, r);
  } catch (err) {
    const incerto = err instanceof banco.Incerto;
    // caiu a sessao antes de confirmar: nada saiu, entra de novo e tenta mais 1 vez
    if (!incerto && vez === 1 && /deslogou/.test(err.message) && (await reentrar())) { log(`#${p.id}: sessão caiu, entrei de novo, tentando outra vez`); return tentar(p, 2); }
    log(`#${p.id}: ${incerto ? '🚨 INCERTO' : '❌ não pagou'}: ${err.message}`);
    await api('POST', `/${p.id}/falhou`, { motivo: err.message, incerto }).catch((e) => log('⚠️ falhou:', e.message));
    if (/deslogou/.test(err.message)) await alerta('O app do banco deslogou. Entre no celular (código e clave) para o robô voltar a pagar.');
  }
}

// caiu no login: entra sozinho com a clave salva; avisa uma vez se nao der
let avisou = '';
async function reentrar() {
  const r = await login.entrar().catch((err) => err.message);
  if (r === true) { if (avisou) log('🔑 entrou de novo no app'); avisou = ''; return true; }
  if (r !== avisou && !/há pouco/.test(r)) { avisou = r; log('🔑', r); await alerta(`O app do banco deslogou: ${r}.`); }
  return false;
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
    if (!(await banco.naFrente())) { await banco.abrir(); await a.espera(5000); } // tem pedido: traz o app pra frente
    if (!(await banco.logado()) && !(await reentrar())) return null;
    return umPedido(p);
  }
  return null;
}

(async () => {
  if (!TOKEN) { console.error('Falta ROBO_TOKEN no .env'); process.exit(1); }
  await a.adb(['get-state']).catch(() => { console.error('Celular não conectado no adb'); process.exit(1); });
  log(`🤖 robô do Banco Económico ligado (${URL})`);
  for (;;) {
    try { await ciclo(); } catch (err) { log('⚠️', err.message); }
    await a.espera(15000);
  }
})();
