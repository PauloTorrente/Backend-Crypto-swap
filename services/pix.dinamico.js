// pix copia e cola dinamico: o valor fica num link do banco que cobra, aqui busca e le
const https = require('https');
const dns = require('dns');
const net = require('net');

const TEMPO_MS = 6000;
const MAX_BYTES = 100 * 1024;

// o link vem de fora: so deixa ir pra internet publica, nunca pra rede interna do servidor
const internos = new net.BlockList();
for (const [ip, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) internos.addSubnet(ip, n);
const ipv6Publico = new net.BlockList();
ipv6Publico.addSubnet('2000::', 3, 'ipv6');
const publico = (ip) => (net.isIPv6(ip) ? ipv6Publico.check(ip, 'ipv6') : net.isIPv4(ip) && !internos.check(ip));

function lookup(host, op, cb) {
  dns.lookup(host, op, (err, end, familia) => {
    if (err) return cb(err);
    const ips = Array.isArray(end) ? end.map((x) => x.address) : [end];
    return ips.length && ips.every(publico) ? cb(null, end, familia) : cb(new Error('endereço interno'));
  });
}

// o codigo traz o link sem https://
function endereco(url) {
  let u;
  try { u = new URL(`https://${String(url).trim().replace(/^https:\/\//i, '')}`); } catch { return null; }
  const ok = !u.username && !u.password && !u.port && /\.[a-z][a-z0-9-]+$/i.test(u.hostname);
  return ok ? u : null;
}

// nao segue redirecionamento
function buscar(u) {
  return new Promise((ok, erro) => {
    const req = https.get(u, { lookup, headers: { Accept: 'application/jose, */*' } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return erro(new Error(`HTTP ${res.statusCode}`)); }
      let corpo = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { corpo += d; if (corpo.length > MAX_BYTES) req.destroy(new Error('resposta grande demais')); });
      res.on('end', () => ok(corpo));
      return res.on('error', erro);
    });
    const relogio = setTimeout(() => req.destroy(new Error('demorou demais')), TEMPO_MS);
    req.on('error', erro);
    req.on('close', () => clearTimeout(relogio));
  });
}

// resposta e um JWS (cabecalho.dados.assinatura): os dados da cobranca ficam no meio
function ler(jws, agora = Date.now()) {
  const c = JSON.parse(Buffer.from(String(jws).trim().split('.')[1] || '', 'base64url').toString('utf8'));
  if (c.status && c.status !== 'ATIVA') return { erro: c.status === 'CONCLUIDA' ? 'Essa cobrança já foi paga.' : 'Essa cobrança foi cancelada por quem cobra.' };
  const { criacao, expiracao } = c.calendario || {};
  if (criacao && expiracao && new Date(criacao).getTime() + Number(expiracao) * 1000 < agora) return { erro: 'Essa cobrança já venceu. Peça um código novo.' };
  const v = c.valor || {};
  const amount = Math.round(Number(v.final || v.original) * 100) / 100; // final: com juros, multa e desconto
  return { amount: amount > 0 ? amount : null, name: (c.recebedor && c.recebedor.nome) || null };
}

const rede = { buscar }; // separado pra trocar no teste

// { amount, name } ou { erro }; {} = nao deu pra ler, ai pergunta o valor
async function consultar(url) {
  const u = endereco(url);
  if (!u) return {};
  try { return ler(await rede.buscar(u)); } catch (err) {
    console.warn(`⚠️ Pix dinâmico (${u.hostname}):`, err.message);
    return err.message === 'HTTP 410' ? { erro: 'Essa cobrança não vale mais (venceu ou foi encerrada). Peça um código novo.' } : {};
  }
}

module.exports = { consultar, ler, endereco, publico, buscar, rede };
