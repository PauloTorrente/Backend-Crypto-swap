// cliente que escreve em vez de tocar no botao: vira o mesmo botao
const BS = '(bob|bs|bolivianos?)';
const RS = '(brl|reais|real|reales)';
const PARA = '\\s*(a|para|pra|en|em|->|➡️|→)\\s*';
const SIM = /^(s[ií]|sim|ok|okay|dale|confirmo|confirmar|confirmado|correcto|certo|isso|claro|de acuerdo|est[aá] bien|s[ií],? (correcto|confirmo|proceda|al mismo)|sim,? (est[aá] certo|pode fazer|o mesmo))$/i;
const NAO = /^(no|n[aã]o)$/i;
const CANCELAR = /^(cancelar|cancela|cancele|cancelar pedido)$/i;
const HUMANO = /^((quiero |quero )?(hablar|falar) con? (un |uma? )?(asesor|persona|humano)|(quero )?falar com (um |uma )?(atendente|pessoa|humano)|asesor|atendente|humano)$/i;
const OBRIGADO = /^((muchas |mil )?gracias|(muito )?obrigad[oa]|valeu|ok|okay|listo|perfecto|perfeito|vale|dale|[👍🙏👌🤝❤️\s]+)$/iu;

const limpo = (texto) => String(texto || '').replace(/[.!¡¿?]+/g, '').trim();

// "BRL a BOB" ou "reales a bolivianos"
function moeda(texto) {
  const x = limpo(texto).toLowerCase();
  const vale = (de, para) => new RegExp(`(^|\\s)${de}${PARA}${para}$`).test(x);
  if (vale(BS, RS)) return 'BOB';
  return vale(RS, BS) ? 'BRL' : null;
}

// s = passo da conversa, p = pedido aberto; devolve o id do botao ou undefined
function botao(texto, s, p) {
  const x = limpo(texto);
  if (HUMANO.test(x)) return 'humano';
  if (CANCELAR.test(x) && ['cred_ok', 'cred_valor'].includes(s.passo)) return 'cred_no'; // e o pix novo, nao o anterior
  if (!p && CANCELAR.test(x) && s.passo === 'valor') return 'menu';
  if (p && CANCELAR.test(x)) return `cancelar:${p.id}`;
  const sim = SIM.test(x);
  if (!sim && !NAO.test(x) && !CANCELAR.test(x)) return undefined;
  if (s.passo === 'confirmar') return sim ? 'ok' : 'menu';
  if (s.passo === 'cred_ok') return sim ? 'cred_ok' : 'cred_no';
  if (!p || p.status !== 'DESTINO') return undefined;
  if (s.passo === 'salvo') return `${sim ? 'mesmo' : 'nova'}:${p.id}`;
  return s.passo === 'destino' && s.destino ? `${sim ? 'certo' : 'nova'}:${p.id}` : undefined;
}

// "500", "Bs 500" ou "500 reales" -> { valor, moeda } (moeda null = nao disse)
function valor(texto, parse) {
  const m = String(texto).trim().replace(/^(quiero|quero|necesito|preciso|son|s[aã]o|env[ií]o|(voy a|vou) enviar)\s+(enviar |mandar |de )?/i, '').match(/^(r\$|bs\.?|bob|brl)?\s*([\d.,]+)\s*(reais|reales|real|brl|bolivianos?|bob|bs\.?)?$/i);
  if (!m) return { valor: NaN, moeda: null };
  const dita = (m[1] || m[3] || '').toLowerCase();
  return { valor: parse(m[2]), moeda: !dita ? null : /^(r|brl)/.test(dita) ? 'BRL' : 'BOB' };
}

const obrigado = (texto) => OBRIGADO.test(limpo(texto));

module.exports = { moeda, botao, valor, obrigado };
