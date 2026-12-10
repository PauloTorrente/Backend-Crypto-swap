// cotacao do p2p (binance e bybit) so com anuncios que aceitam valor grande
// regra: o minimo do anuncio tem que ser baixo e o maximo alto, cada moeda com o seu limite
const PAGES = 10; // vai ate a pagina 10 se precisar
const PER_PAGE = 20;
const TOP = 10; // mediana dos 10 melhores que passam no filtro
const OUTLIER = 0.05; // ignora anuncio 5% fora do preco de referencia
const env = (k, padrao) => Number(process.env[k] || padrao);
// na moeda do anuncio: bob ~ 2,1x o real
const LIMITES = {
  BOB: { minAte: env('P2P_BOB_MIN_ATE', env('P2P_MIN_ATE', 1000)), maxDesde: env('P2P_BOB_MAX_DESDE', env('P2P_MAX_DESDE', 50000)) },
  BRL: { minAte: env('P2P_BRL_MIN_ATE', 1000), maxDesde: env('P2P_BRL_MAX_DESDE', 20000) },
};
const limite = (fiat) => LIMITES[fiat] || LIMITES.BOB;
const TIMEOUT_MS = 8000;

async function post(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (!res.ok) throw new Error(`${url} respondeu ${res.status}`);
  return res.json();
}

function median(values) {
  const s = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) throw new Error('nenhum anúncio P2P encontrado');
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// cada corretora devolve a pagina ja no formato { price, min, max }
const PAGE = {
  binance: async (fiat, side, page) => {
    const body = await post('https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search', {
      asset: 'USDT', fiat, tradeType: side === 'buy' ? 'BUY' : 'SELL', page, rows: PER_PAGE, payTypes: [], publisherType: null
    });
    return (body.data || []).map(({ adv }) => ({
      price: parseFloat(adv.price),
      min: parseFloat(adv.minSingleTransAmount),
      max: parseFloat(adv.dynamicMaxSingleTransAmount || adv.maxSingleTransAmount)
    }));
  },
  bybit: async (fiat, side, page) => {
    // side "1" = quem vende usdt (cliente compra), "0" = quem compra
    const body = await post('https://api2.bybit.com/fiat/otc/item/online', {
      tokenId: 'USDT', currencyId: fiat, side: side === 'buy' ? '1' : '0', size: String(PER_PAGE), page: String(page), amount: ''
    });
    return (body.result?.items || []).map(ad => ({
      price: parseFloat(ad.price), min: parseFloat(ad.minAmount), max: parseFloat(ad.maxAmount)
    }));
  }
};

const accepts = (ad, fiat) => ad.min <= limite(fiat).minAte && ad.max >= limite(fiat).maxDesde;

// varre as paginas ate achar TOP anuncios bons
async function sidePrice(exchange, fiat, side) {
  let ref = null;
  const good = [];
  for (let page = 1; page <= PAGES && good.length < TOP; page++) {
    const ads = await PAGE[exchange](fiat, side, page);
    if (page === 1) ref = ads.length ? median(ads.slice(0, 10).map(a => a.price)) : null;
    good.push(...ads.filter(a => accepts(a, fiat) && (!ref || Math.abs(a.price / ref - 1) <= OUTLIER)));
    if (ads.length < PER_PAGE) break; // acabou os anuncios
  }
  if (good.length) return median(good.slice(0, TOP).map(a => a.price));
  if (ref === null) throw new Error('nenhum anúncio P2P encontrado');
  // ninguem aceita o valor: usa a referencia da pagina 1 mas avisa
  const { minAte, maxDesde } = limite(fiat);
  console.warn(`⚠️  ${exchange} p2p ${fiat} ${side}: nenhum anúncio aceita ${minAte} a ${maxDesde}, usando a pagina 1`);
  if (ref === null) throw new Error('nenhum anúncio P2P encontrado');
  return ref;
}

async function p2pQuote(exchange, fiat) {
  const [buy, sell] = await Promise.all([sidePrice(exchange, fiat, 'buy'), sidePrice(exchange, fiat, 'sell')]);
  return { buy, sell };
}

module.exports = {
  binanceP2P: (fiat) => p2pQuote('binance', fiat),
  bybitP2P: (fiat) => p2pQuote('bybit', fiat),
  LIMITES
};
