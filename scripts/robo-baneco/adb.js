// conversa com o celular pelo adb: le a tela (uiautomator) e toca nos elementos
const { execFile } = require('child_process');

const ADB = process.env.ADB_PATH || 'C:/DonJuan/tools/platform-tools/adb.exe';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

function rodar(args, { bin = false, timeout = 30000 } = {}) {
  return new Promise((ok, erro) => {
    execFile(ADB, args, { encoding: bin ? 'buffer' : 'utf8', maxBuffer: 20 * 1024 * 1024, timeout }, (err, out, stderr) =>
      err ? erro(new Error(`adb ${args[args[0] === '-s' ? 2 : 0]}: ${String(stderr || err.message).trim().slice(0, 200)}`)) : ok(out));
  });
}

const SERIAL = process.env.ROBO_SERIAL || '109443739R101875'; // o TECNO
const semFio = (id) => /:|_adb-tls/.test(id);
async function ligados() {
  const ids = String(await rodar(['devices'])).split('\n').slice(1).map((l) => l.trim().split(/\s+/)).filter(([id, st]) => id && st === 'device').map(([id]) => id);
  return ids.filter((id) => id.includes(SERIAL) || id.includes(':')); // outro celular no cabo nao serve
}

// a porta da depuracao wifi muda sempre: acha o celular na rede pelo mdns
async function conectarWifi() {
  const lista = String(await rodar(['mdns', 'services']).catch(() => '')).split('\n');
  const achados = lista.filter((l) => l.includes(SERIAL) && l.includes('_adb-tls-connect')).map((l) => (l.match(/\d+(\.\d+){3}:\d+/) || [])[0]);
  for (const host of [...achados, process.env.ROBO_ADB_HOST].filter(Boolean)) await rodar(['connect', host], { timeout: 15000 }).catch(() => {});
}

// mesmo celular no cabo e no wifi aparece 2x: fixa um (cabo primeiro)
let alvo = process.env.ANDROID_SERIAL || null;
async function escolher() {
  let ids = await ligados();
  if (!ids.length) { await conectarWifi(); ids = await ligados(); }
  alvo = ids.find((id) => !semFio(id)) || ids[0] || null;
  if (!alvo) throw new Error('adb: celular do banco não está no cabo nem no Wi-Fi');
}
async function adb(args, op) {
  if (args[0] === 'devices') return rodar(args, op);
  if (!alvo) await escolher();
  try { return await rodar(['-s', alvo, ...args], op); } catch (err) {
    if (!/device .*not found|device offline|no devices/.test(err.message)) throw err;
    await escolher();
    return rodar(['-s', alvo, ...args], op);
  }
}
const sh = (cmd) => adb(['shell', cmd]);

// cada no da tela: { desc, text, classe, clicavel, x1, y1, x2, y2, cx, cy }
async function tela() {
  const xml = await sh('uiautomator dump /sdcard/robo.xml >/dev/null && cat /sdcard/robo.xml');
  const nos = [];
  for (const m of xml.matchAll(/<node ([^>]*)>/g)) {
    const a = {};
    for (const [, k, v1, v2] of m[1].matchAll(/([\w-]+)=(?:"([^"]*)"|'([^']*)')/g)) a[k] = v1 !== undefined ? v1 : v2;
    const b = (a.bounds || '').match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (!b) continue;
    const [x1, y1, x2, y2] = b.slice(1).map(Number);
    const limpa = (s) => String(s || '').replace(/&#10;/g, '\n').replace(/&amp;/g, '&').replace(/&quot;/g, '"');
    nos.push({ desc: limpa(a['content-desc']), text: limpa(a.text), classe: a.class, clicavel: a.clickable === 'true', x1, y1, x2, y2, cx: (x1 + x2) >> 1, cy: (y1 + y2) >> 1 });
  }
  return nos;
}

const achar = (nos, re) => nos.find((n) => re.test(n.desc) || re.test(n.text));
const tudo = (nos) => nos.map((n) => `${n.desc}\n${n.text}`).join('\n');

// espera algo aparecer na tela (ou um erro conhecido)
async function esperar(re, ms = 20000) {
  const ate = Date.now() + ms;
  while (Date.now() < ate) {
    const nos = await tela().catch(() => []);
    if (re.test(tudo(nos))) return nos;
    await espera(1000);
  }
  throw new Error(`não apareceu na tela: ${re}`);
}

const tocar = (x, y) => sh(`input tap ${x} ${y}`);
const tocarNo = (n) => tocar(n.cx, n.cy);
const voltar = () => sh('input keyevent KEYCODE_BACK');
// adb input text nao aceita espaco
const digitar = (t) => sh(`input text "${String(t).replace(/[^\w.,-]/g, (c) => (c === ' ' ? '%s' : ''))}"`);

module.exports = { adb, sh, tela, achar, tudo, esperar, tocar, tocarNo, voltar, digitar, espera };
