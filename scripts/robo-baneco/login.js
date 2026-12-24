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
const caiu = (nos) => /Clave de acceso|Tiempo de inactividad|Sesi[oó]n expirada/.test(a.tudo(nos));
// tem 2 campos: codigo de cliente em cima (ja vem preenchido) e clave embaixo
const campos = (nos) => nos.filter((n) => /EditText/.test(n.classe)).sort((x, y) => x.y1 - y.y1);
const campo = (nos) => campos(nos).pop();
const codigo = (nos) => (campos(nos).length > 1 ? campos(nos)[0].text.length : null);
let erros = 0;
let entrou = 0; // hora do ultimo login
// o token do banco vence mesmo com toque na tela: login velho nao serve pra pagar
const velho = () => Date.now() - entrou > Number(process.env.ROBO_SESSAO_MIN || 5) * 60000;

// tela de inatividade/sessao expirada tem camada por cima que come o toque: fecha e abre o app, login limpo
async function reabrir() {
  await a.sh('am force-stop com.baneco.application');
  await a.espera(2000);
  await a.sh('monkey -p com.baneco.application -c android.intent.category.LAUNCHER 1');
  return a.esperar(/Clave de acceso/, 40000).catch(() => a.tela());
}

// true = entrou; string = motivo de nao ter entrado
async function entrar(renovar = false) {
  if (travado) return 'login automático travado depois de 2 erros: entre na mão e reinicie o robô';
  if (Date.now() - ultima < 3 * 60000) return 'tentou entrar há pouco';
  if (!renovar && !caiu(await a.tela())) return true;
  const c = await clave();
  if (!c) return 'sem clave salva (rode tools\\salvar-clave-baneco.cmd)';
  ultima = Date.now();
  let nos = await reabrir();
  if (!naTelaDeLogin(nos)) return /Inicio/.test(a.tudo(nos)) || 'reabri o app mas a tela de login não apareceu';
  const cod = codigo(nos);
  if (cod === 0) return 'o código de cliente está vazio: entre na mão uma vez';
  await a.tocarNo(campo(nos));
  await a.espera(1000);
  await a.digitar(c);
  await a.espera(800);
  nos = await a.tela();
  // so aperta Ingresar se a clave entrou inteira, senao nao gasta tentativa no banco
  if (codigo(nos) !== cod) return 'o código de cliente mudou ao digitar; não apertei Ingresar';
  const n = String((campo(nos) || {}).text || '').length;
  if (n !== c.length) return `não consegui digitar a clave (o campo ficou com ${n} de ${c.length} caracteres); não apertei Ingresar`;
  const ir = a.achar(nos, /^Ingresar$/);
  if (ir) await a.tocarNo(ir); else await a.sh('input keyevent KEYCODE_ENTER');
  try {
    await a.esperar(/Inicio/, 40000);
    erros = 0;
    entrou = Date.now();
    return true;
  } catch {
    erros += 1;
    if (erros >= 2) travado = true;
    return `a clave foi digitada inteira mas não entrou (${erros}/2)${travado ? '; parei de tentar para não bloquear a conta' : ''}`;
  }
}

module.exports = { entrar, velho, naTelaDeLogin };
