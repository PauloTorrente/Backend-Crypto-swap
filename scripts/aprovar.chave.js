// chave de aprovacao do bot: fica SO neste PC, em ~/.donjuan-bot, criptografada com senha
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');

const DIR = path.join(os.homedir(), '.donjuan-bot');
const KEY_FILE = path.join(DIR, 'aprovacao.key');

// um leitor so pro programa todo, guarda as linhas numa fila; escondido = nao mostra o que digita (senha)
let rl = null;
let mudo = false;
const fila = [];
const esperando = [];
function leitor() {
  if (rl) return rl;
  rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
  const escreve = rl._writeToOutput.bind(rl);
  rl._writeToOutput = (s) => { if (!mudo) escreve(s); };
  rl.on('line', (l) => (esperando.length ? esperando.shift()(l) : fila.push(l)));
  rl.on('close', () => { while (esperando.length) esperando.shift()(''); });
  return rl;
}
function pergunta(texto, escondido = false) {
  leitor();
  process.stdout.write(texto);
  mudo = escondido;
  return new Promise((resolve) => {
    const fim = (l) => {
      if (escondido) process.stdout.write('\n');
      mudo = false;
      resolve(String(l).trim());
    };
    if (fila.length) fim(fila.shift());
    else esperando.push(fim);
  });
}
const fechar = () => rl && rl.close();

// cria o par de chaves; a publica vai pro Render, a privada nunca sai daqui
async function gerarChave() {
  if (fs.existsSync(KEY_FILE)) throw new Error(`já existe uma chave em ${KEY_FILE} (apague só se quiser trocar)`);
  const senha = await pergunta('Crie uma senha para a chave (mín. 10 letras): ', true);
  if (senha.length < 10) throw new Error('senha curta demais');
  if ((await pergunta('Repita a senha: ', true)) !== senha) throw new Error('as senhas não batem');
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: senha },
  });
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(KEY_FILE, privateKey, { mode: 0o600 });
  return publicKey.toString('base64');
}

async function abrirChave() {
  if (!fs.existsSync(KEY_FILE)) throw new Error('este PC não tem a chave de aprovação. Rode: npm run aprovar -- chave');
  const senha = await pergunta('Senha da chave de aprovação: ', true);
  try {
    return crypto.createPrivateKey({ key: fs.readFileSync(KEY_FILE), format: 'pem', passphrase: senha });
  } catch {
    throw new Error('senha da chave errada');
  }
}

// assina o pedido do mesmo jeito que o servidor confere (services/telegram/aprovacao.js)
function assinar(chave, acao, alvos = []) {
  const ts = Date.now();
  const msg = `donjuan-aprovacao|${acao}|${alvos.join(',')}|${ts}`;
  return { acao, alvos, ts, assinatura: crypto.sign(null, Buffer.from(msg), chave).toString('base64') };
}

module.exports = { KEY_FILE, pergunta, fechar, gerarChave, abrirChave, assinar };
