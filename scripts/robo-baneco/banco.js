// telas do app do Banco Economico; mapa em C:/DonJuan/tools/baneco-robo-mapa.txt
const fs = require('fs');
const os = require('os');
const path = require('path');
const a = require('./adb');

const APP = 'com.baneco.application';
const CONTA = process.env.ROBO_CONTA || '1031224908'; // DON JUAN S.R.L.
const DESLOGOU = /Tiempo de inactividad|Clave de acceso|Sesi[oó]n expirada/;
const PASTA = '/sdcard/Pictures/DonJuanRobo';

class Seguro extends Error {} // deu ruim ANTES de confirmar: nao pagou
class Incerto extends Error {} // deu ruim DEPOIS de confirmar: pode ter pago

const naFrente = async () => /com\.baneco\.application/.test(await a.sh('dumpsys window | grep -m1 mCurrentFocus'));
const abrir = () => a.sh(`monkey -p ${APP} -c android.intent.category.LAUNCHER 1`);
const bs = (t) => Number(String(t).replace(/,/g, ''));

// espera na tela, mas se o banco derrubar a sessao no meio para tudo (nada foi pago ainda)
async function ver(re, ms) {
  const nos = await a.esperar(new RegExp(`${re.source}|${DESLOGOU.source}`, re.flags), ms);
  if (DESLOGOU.test(a.tudo(nos)) && !re.test(a.tudo(nos))) throw new Seguro('o app deslogou (sessão expirada)');
  return nos;
}

async function logado() {
  return !DESLOGOU.test(a.tudo(await a.tela()));
}

// volta pro inicio apertando BACK; se cair no login para tudo
async function inicio() {
  if (!(await naFrente())) { await abrir(); await a.espera(5000); }
  for (let i = 0; i < 6; i++) {
    const nos = await a.tela();
    if (DESLOGOU.test(a.tudo(nos))) throw new Seguro('o app deslogou');
    const ini = nos.find((n) => n.desc === 'Inicio');
    if (ini) { await a.tocarNo(ini); await a.espera(2000); return; }
    await a.voltar();
    await a.espera(1500);
  }
  throw new Seguro('não achei a tela inicial do app');
}

// toque leve so se o app estiver na frente e parado no inicio (nao atrapalha quem usa o celular)
async function manterVivo() {
  if (!(await naFrente())) return;
  const ini = (await a.tela()).find((n) => n.desc === 'Inicio');
  if (ini) await a.tocarNo(ini);
}

async function saldo() {
  await inicio();
  const card = (await a.esperar(/Hola/)).find((n) => n.desc.includes(CONTA) && /Bs[\d,]+\.\d{2}/.test(n.desc));
  return card ? bs(card.desc.match(/Bs([\d,]+\.\d{2})/)[1]) : null;
}

// joga a foto do QR na galeria; vira a foto mais nova
async function mandarQr(id, b64) {
  const local = path.join(os.tmpdir(), `donjuan-qr-${id}.png`);
  fs.writeFileSync(local, Buffer.from(b64, 'base64'));
  const remoto = `${PASTA}/pedido-${id}-${Date.now()}.png`;
  await a.sh(`mkdir -p ${PASTA}`);
  await a.adb(['push', local, remoto]);
  fs.unlinkSync(local);
  await a.sh(`touch ${remoto} && am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file://${remoto}`);
  await a.espera(3000);
}

// a foto mais nova do seletor tem que ser de agora (no relogio do celular), senao pagaria um QR velho
async function fotoDeAgora(desc) {
  const m = desc.match(/(\d{1,2}) de .* (\d{1,2}):(\d{2})/);
  const [dia, h, mi] = (await a.sh('date +"%d %H %M"')).trim().split(' ').map(Number);
  return Boolean(m) && Number(m[1]) === dia && Math.abs(h * 60 + mi - (Number(m[2]) * 60 + Number(m[3]))) <= 3;
}

async function abrirQr() {
  await inicio();
  await a.tocarNo((await a.tela()).find((n) => n.desc === 'QR/Transferir' && n.cy > 2000));
  await a.tocarNo(a.achar(await ver(/Pagar QR/), /^Pagar QR$/));
  await a.tocarNo(a.achar(await ver(/QR desde la Galer/), /QR desde la Galer/));
  const fotos = (await a.esperar(/Item Foto|Foto selecionada/)).filter((n) => /^(Item Foto|Foto selecionada)/.test(n.desc))
    .sort((x, y) => x.y1 - y.y1 || x.x1 - y.x1);
  if (!fotos.length || !(await fotoDeAgora(fotos[0].desc))) throw new Seguro(`a foto mais nova da galeria não é o QR do pedido (${fotos[0] && fotos[0].desc})`);
  await a.tocarNo(fotos[0]);
  await a.tocarNo(a.achar(await ver(/Concluir/), /^Concluir$/));
  const nos = await ver(/Pago con QR|inv[aá]lid|vencid|no es posible|error/i, 25000);
  if (!/Pago con QR/.test(a.tudo(nos))) throw new Seguro(`o banco não aceitou o QR: ${a.tudo(nos).replace(/\s+/g, ' ').slice(0, 150)}`);
  return nos;
}

// preenche e confere; devolve a tela do "Estas seguro?"
async function preencher(bob, nota) {
  let nos = await a.tela();
  const info = a.achar(nos, /^Beneficiario/).desc;
  const campos = () => nos.filter((n) => n.classe === 'android.widget.EditText').sort((x, y) => x.y1 - y.y1);
  if (/Ingresa el monto/.test(info)) {
    await a.tocarNo(campos()[0]); await a.digitar(bob.toFixed(2)); await a.voltar(); await a.espera(1500);
    nos = await a.tela();
  }
  const notaCampo = campos().pop();
  if (notaCampo) { await a.tocarNo(notaCampo); await a.digitar(nota); await a.voltar(); await a.espera(1500); }
  await a.tocarNo(a.achar(await a.tela(), /^Cuenta a utilizar/));
  await a.tocarNo((await ver(new RegExp(CONTA))).find((n) => n.desc.startsWith(CONTA)));
  await a.espera(1500);
  for (let i = 1; ; i++) {
    await a.tocarNo(a.achar(await a.tela(), /^Continuar$/));
    nos = await ver(/Estás seguro|demorando|Cod:/, 30000);
    if (/Estás seguro/.test(a.tudo(nos))) break;
    if (i >= 3) throw new Seguro('o banco ficou "demorando" 3 vezes (cód. f10000)');
    await a.voltar(); await a.espera(20000);
  }
  const conf = nos.find((n) => /Importe/.test(n.desc) && /Cuenta origen/.test(n.desc)).desc;
  const valor = bs((conf.match(/Importe\s*Bs([\d,]+\.\d{2})/) || [])[1]);
  if (Math.abs(valor - bob) > 0.001 || !conf.includes(`Cuenta origen: CA: ${CONTA}`)) {
    await a.voltar();
    throw new Seguro(`conferência não bateu: tela Bs ${valor}, pedido Bs ${bob.toFixed(2)}`);
  }
  return { nos, beneficiario: info.split('\n')[1], destino: (info.match(/Banco destino: ([^\n]+)\n.*Cuenta destino: (\S+)/s) || []).slice(1).join(' ') };
}

async function pagarQr({ id, bob, qr, nota, envio }) {
  await (envio || mandarQr(id, qr));
  await abrirQr();
  const { nos, beneficiario, destino } = await preencher(bob, nota);
  const volta = nos.find((n) => n.clicavel && n.classe === 'android.widget.ImageView' && n.y1 > 1500);
  // daqui pra frente o dinheiro pode ter saido, ate se o wifi cair no meio do toque
  try { await a.tocar(612, volta ? volta.cy : 1946); } catch (err) { throw new Incerto(`conexão caiu ao confirmar: ${err.message}`); }
  let fim;
  try { fim = await a.esperar(/Procesada|Rechazad|error|demorando/i, 45000); } catch { throw new Incerto('sem resposta depois de confirmar'); }
  const r = fim.find((n) => /Nro\. de transacci/.test(n.desc));
  if (!r || !/Procesada/.test(r.desc)) throw new Incerto(`resposta estranha: ${a.tudo(fim).replace(/\s+/g, ' ').slice(0, 150)}`);
  const transacao = (r.desc.match(/Nro\. de transacción: (\d+)/) || [])[1];
  const autorizacao = (r.desc.match(/Código de autorización: (\d+)/) || [])[1];
  const png = await baixarComprovante(fim).catch(() => null);
  await inicio().catch(() => {});
  return { transacao, autorizacao, beneficiario: `${beneficiario} · ${destino}`, png };
}

// 3o icone embaixo baixa o comprovante em /sdcard/Pictures/QR <data> (n).png
async function baixarComprovante(nos) {
  const antes = await a.sh('ls -t /sdcard/Pictures | head -1');
  const icones = nos.filter((n) => n.clicavel && n.classe === 'android.widget.ImageView' && n.y1 > 2200).sort((x, y) => x.x1 - y.x1);
  await a.tocarNo(icones[2]);
  await a.espera(3000);
  const nome = (await a.sh('ls -t /sdcard/Pictures | head -1')).trim();
  if (!nome || nome === antes.trim() || !/\.png$/.test(nome)) throw new Error('comprovante não baixou');
  return (await a.adb(['exec-out', `cat "/sdcard/Pictures/${nome}"`], { bin: true })).toString('base64');
}

module.exports = { Seguro, Incerto, logado, naFrente, abrir, inicio, manterVivo, saldo, pagarQr, mandarQr, abrirQr, preencher, DESLOGOU };
