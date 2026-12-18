const STOPWORDS = new Set(['DE', 'DA', 'DO', 'DOS', 'DAS', 'DEL', 'LA', 'LAS', 'LOS', 'Y', 'E', 'LTDA', 'SRL', 'S', 'A', 'SA', 'ME', 'EIRELI']);

// "TRASP.CTAS.TERCEROS LIMPIAS M RICARDO (B.NACIONAL ...) APOYO" → ['LIMPIAS', 'RICARDO']
function nameTokens(raw) {
  const s = String(raw || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/^(TRASP\.?CTAS\.?TERCEROS|BWEB:|PIX (RECEBIDO|ENVIADO) (DE|PARA))\s*/, '')
    .split('(')[0] // o que vem depois do banco é a nota da transferência
    .replace(/[^A-Z ]/g, ' ');
  return [...new Set(s.split(/\s+/).filter(t => t.length >= 2 && !STOPWORDS.has(t)))];
}

const titleCase = tokens => tokens.map(t => t[0] + t.slice(1).toLowerCase()).join(' ');

// Peso de cada palavra: sobrenome raro vale mais que "MARIA" ou "JOSE"
function buildIdf(txs) {
  const df = new Map();
  for (const t of txs) for (const tok of t.tokens) df.set(tok, (df.get(tok) || 0) + 1);
  const n = txs.length;
  return tok => Math.log((n + 1) / ((df.get(tok) || 0) + 1));
}

// 0..1: parte do nome mais curto que aparece no outro
function nameSimilarity(a, b, idf) {
  if (!a.length || !b.length) return 0;
  const setB = new Set(b);
  const weight = toks => toks.reduce((s, t) => s + idf(t), 0);
  const shared = weight(a.filter(t => setB.has(t)));
  return shared ? Math.min(1, shared / Math.min(weight(a), weight(b))) : 0;
}

// Apelido do P2P parecido com o nome do banco: "quispePaniagua" ↔ "Ivan Quispe Paniagua"
function nicknameMatches(nickname, tokens) {
  const parts = String(nickname)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toUpperCase()
    .split(/[^A-Z]+/)
    .filter(p => p.length >= 4 && p !== 'USER');
  const commonPrefix = (a, b) => {
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    return i;
  };
  return parts.some(p =>
    tokens.some(t => t.length >= 4 && (t.startsWith(p) || p.startsWith(t) || commonPrefix(p, t) >= 5))
  );
}

module.exports = { nameTokens, titleCase, buildIdf, nameSimilarity, nicknameMatches };
