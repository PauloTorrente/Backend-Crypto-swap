// entra de novo no app quando cai por inatividade; a clave fica cifrada pelo windows (tools/salvar-clave-baneco.cmd)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const a = require('./adb');

const ARQ = process.env.ROBO_CLAVE_ARQ || path.join(os.homedir(), '.donjuan-bot', 'baneco.clave');
let travado = false; // errou uma vez: nao tenta mais pra nao bloquear a conta
let ultima = 0;

// abre o arquivo com o DPAPI do usuario do windows (so esse usuario nesse pc consegue)
function clave() {
  if (!fs.existsSync(ARQ)) return Promise.resolve(null);
  const ps = '$s = Get-Content -LiteralPath $env:CLAVE_ARQ | ConvertTo-SecureString; [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))';
  return new Promise((ok) => execFile('powershell', ['-NoProfile', '-Command', ps], { env: { ...process.env, CLAVE_ARQ: ARQ } },
    (err, out) => ok(err ? null : String(out).trim() || null)));
}

const naTelaDeLogin = (nos) => /Clave de acceso/.test(a.tudo(nos)) && nos.some((n) => /EditText/.test(n.classe));

// "Sesion expirada" vem como um bloco so (nao da pra achar o Aceptar): fecha e abre o app, cai no login
async function fecharAviso() {
  const nos = await a.tela();
  if (!/Sesi[oó]n expirada/.test(a.tudo(nos))) return nos;
  await a.sh('am force-stop com.baneco.application');
  await a.espera(1500);
  await a.sh('monkey -p com.baneco.application -c android.intent.category.LAUNCHER 1');
  return a.esperar(/Clave de acceso/, 30000).catch(() => a.tela());
}

// true = entrou; string = motivo de nao ter entrado
async function entrar() {
  if (travado) return 'login automático travado depois de um erro: entre na mão e reinicie o robô';
  if (Date.now() - ultima < 5 * 60000) return 'tentou entrar há pouco';
  const nos = await fecharAviso();
  if (!naTelaDeLogin(nos)) return true;
  const c = await clave();
  if (!c) return 'sem clave salva (rode tools\\salvar-clave-baneco.cmd)';
  ultima = Date.now();
  const campo = nos.find((n) => /EditText/.test(n.classe));
  await a.tocarNo(campo);
  await a.espera(800);
  await a.digitar(c);
  await a.espera(500);
  const ir = a.achar(await a.tela(), /^Ingresar$/);
  if (ir) await a.tocarNo(ir); else await a.sh('input keyevent KEYCODE_ENTER');
  try {
    await a.esperar(/Inicio/, 30000);
    return true;
  } catch {
    travado = true;
    return 'a clave não entrou (errada ou o banco pediu outra coisa); parei de tentar para não bloquear a conta';
  }
}

module.exports = { entrar, naTelaDeLogin };
