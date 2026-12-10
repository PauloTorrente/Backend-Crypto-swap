// aprova ou remove quem usa o bot. So funciona no PC que tem a chave (~/.donjuan-bot)
//   npm run aprovar                          -> lista e pergunta de cada pendente
//   npm run aprovar -- chave                 -> cria a chave deste PC (uma vez so)
//   npm run aprovar -- somente @a @b         -> deixa SO essas contas, remove o resto
//   npm run aprovar -- remover @a            -> tira uma conta
const { KEY_FILE, pergunta, fechar, gerarChave, abrirChave, assinar } = require('./aprovar.chave');

const URL = (process.env.BOT_URL || 'https://backend-crypto-swap.onrender.com').replace(/\/$/, '');

async function chamar(chave, acao, alvos) {
  const res = await fetch(`${URL}/api/telegram/aprovacao`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(assinar(chave, acao, alvos)),
    signal: AbortSignal.timeout(90000), // render pode estar acordando
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`servidor recusou: ${body.erro || res.status}`);
  return body;
}

const arroba = (u) => (u.username ? `@${u.username}` : String(u.name || '').startsWith('@') ? u.name : '');
const linha = (u) => `${u.aprovado ? '✅' : '⏳'} ${u.name || '(sem nome)'} ${arroba(u) && arroba(u) !== u.name ? arroba(u) : ''} · chat ${u.chat_id}`;
// acha a conta pelo @ ou pelo chat_id
const acha = (lista, alvo) => lista.find((u) => u.chat_id === alvo || arroba(u).toLowerCase() === alvo.toLowerCase().replace(/^@?/, '@'));

async function interativo(chave, lista) {
  const pend = lista.filter((u) => !u.aprovado);
  if (!pend.length) return console.log('\nNenhum pedido pendente.');
  for (const u of pend) {
    const r = await pergunta(`\nAprovar ${linha(u)}? (s = aprovar / r = remover / Enter = deixar pendente) `);
    if (r.toLowerCase() === 's') console.log('→ aprovado:', (await chamar(chave, 'aprovar', [u.chat_id])).aprovados.join(', '));
    if (r.toLowerCase() === 'r') console.log('→ removido:', (await chamar(chave, 'revogar', [u.chat_id])).removidos.join(', '));
  }
}

async function somente(chave, lista, nomes) {
  const ficam = nomes.map((n) => acha(lista, n));
  nomes.forEach((n, i) => { if (!ficam[i]) console.log(`⚠️  ${n} não está na lista (precisa mandar /start SENHA no bot antes)`); });
  const ids = ficam.filter(Boolean).map((u) => u.chat_id);
  const saem = lista.filter((u) => !ids.includes(u.chat_id));
  console.log('\nFicam:', ids.length ? ficam.filter(Boolean).map(linha).join('\n       ') : '(ninguém)');
  console.log('Saem: ', saem.length ? saem.map(linha).join('\n       ') : '(ninguém)');
  if ((await pergunta('\nConfirma? (s/n) ')).toLowerCase() !== 's') return console.log('Nada feito.');
  if (ids.length) console.log('→ aprovados:', (await chamar(chave, 'aprovar', ids)).aprovados.join(', '));
  if (saem.length) console.log('→ removidos:', (await chamar(chave, 'revogar', saem.map((u) => u.chat_id))).removidos.join(', '));
  console.log('\nPara só esses enviarem Pix, coloque no Render: TELEGRAM_ADMIN_IDS=' + ids.join(','));
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === 'chave') {
    const pub = await gerarChave();
    console.log(`\n✅ Chave criada em ${KEY_FILE} (não copie esse arquivo pra lugar nenhum).`);
    console.log('\nColoque no Render (backend-crypto-swap → Environment):\n');
    console.log(`TELEGRAM_APPROVAL_PUBKEY=${pub}\n`);
    return;
  }
  const chave = await abrirChave();
  const { usuarios } = await chamar(chave, 'listar', []);
  console.log(`\nContas no bot (${usuarios.length}):`);
  usuarios.forEach((u) => console.log('  ' + linha(u)));
  if (cmd === 'somente') return somente(chave, usuarios, args);
  if (cmd === 'remover') {
    const ids = args.map((a) => acha(usuarios, a)).filter(Boolean).map((u) => u.chat_id);
    if (!ids.length) return console.log('Ninguém encontrado com esse @ ou chat.');
    return console.log('→ removidos:', (await chamar(chave, 'revogar', ids)).removidos.join(', '));
  }
  return interativo(chave, usuarios);
}

main().then(fechar).catch((e) => { console.error('❌', e.message); fechar(); process.exit(1); });
