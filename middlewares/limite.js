// limite de tentativas por chave numa janela de tempo (memoria, serve pra uma instancia so)
function limite({ max, janelaMs, chave = req => req.ip, mensagem = 'Muitas tentativas, tente mais tarde' }) {
  const hits = new Map();

  setInterval(() => {
    const agora = Date.now();
    for (const [k, v] of hits) if (agora - v.inicio > janelaMs) hits.delete(k);
  }, janelaMs).unref();

  return (req, res, next) => {
    const k = chave(req);
    const agora = Date.now();
    let h = hits.get(k);
    if (!h || agora - h.inicio > janelaMs) hits.set(k, (h = { inicio: agora, n: 0 }));
    if (++h.n > max) {
      res.set('Retry-After', String(Math.ceil((h.inicio + janelaMs - agora) / 1000)));
      return res.status(429).json({ message: mensagem });
    }
    next();
  };
}

module.exports = limite;
