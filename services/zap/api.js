// manda mensagem pela api oficial do whatsapp
// env: WHATSAPP_TOKEN, WHATSAPP_PHONE_ID, WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN, WHATSAPP_LIBERADOS
const RAIZ = () => `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION || 'v23.0'}`;
const BASE = () => `${RAIZ()}/${process.env.WHATSAPP_PHONE_ID}`;

const configured = () =>
  ['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_ID', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN'].every((k) => Boolean(process.env[k]));

// WHATSAPP_LIBERADOS: numeros de teste separados por virgula, ou "todos". Vazio nao responde ninguem
const liberados = () => (process.env.WHATSAPP_LIBERADOS || '').trim().toLowerCase();
const aberto = () => liberados() === 'todos';
// compara o final, o whatsapp as vezes tira o 9 do celular do brasil
const liberado = (tel) => aberto() || liberados().split(',').map((x) => x.replace(/\D/g, '')).some((x) => x.length >= 8 && String(tel || '').endsWith(x.slice(-8)));

async function post(path, body) {
  const form = body instanceof FormData;
  const res = await fetch(`${BASE()}/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, ...(!form && { 'Content-Type': 'application/json' }) },
    body: form ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`WhatsApp HTTP ${res.status}: ${String((json.error && json.error.message) || '').slice(0, 200)}`);
  return json;
}

const mandar = (c, conteudo) =>
  post('messages', { messaging_product: 'whatsapp', ...(c.telefone ? { to: c.telefone } : { recipient: c.user_id }), ...conteudo });

const texto = (c, body) => mandar(c, { type: 'text', text: { body } });

// ate 3 botoes de 20 letras: [[id, titulo], ...]
const botoes = (c, body, lista) => mandar(c, {
  type: 'interactive',
  interactive: { type: 'button', body: { text: body }, action: { buttons: lista.map(([id, title]) => ({ type: 'reply', reply: { id, title } })) } },
});

// baixa a foto que o cliente mandou
async function baixar(id) {
  const opts = () => ({ headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` }, signal: AbortSignal.timeout(20000) });
  const info = await (await fetch(`${RAIZ()}/${id}`, opts())).json();
  if (!info.url) throw new Error('WhatsApp não entregou a foto');
  const res = await fetch(info.url, opts());
  if (!res.ok) throw new Error(`foto do WhatsApp HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function imagem(c, png, caption) {
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', 'image/png');
  form.append('file', new Blob([png], { type: 'image/png' }), 'qr.png');
  const { id } = await post('media', form);
  return mandar(c, { type: 'image', image: { id, caption } });
}

module.exports = { configured, aberto, liberado, texto, botoes, imagem, baixar };
