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
  // real tem pouco anuncio: vale quem comeca em 100 reais, e so se tiver perto do preco do usdt
  BRL: { minAte: env('P2P_BRL_MIN_ATE', 100), maxDesde: env('P2P_BRL_MAX_DESDE', 100), longe: env('P2P_BRL_LONGE', 0.03) },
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

// cada corretora devolve a pagina ja no formato { id, nick, price, min, max, pedidos, taxa, bancos }
const PAGE = {
  binance: async (fiat, side, page) => {
    const body = await post('https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search', {
      asset: 'USDT', fiat, tradeType: side === 'buy' ? 'BUY' : 'SELL', page, rows: PER_PAGE, payTypes: [], publisherType: null
    });
    return (body.data || []).map(({ adv, advertiser = {} }) => ({
      id: adv.advNo,
      nick: advertiser.nickName,
      pedidos: Number(advertiser.monthOrderCount) || 0,
      taxa: (Number(advertiser.monthFinishRate) || 0) * 100,
      bancos: (adv.tradeMethods || []).map(m => m.tradeMethodName).filter(Boolean).join(', '),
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
      id: ad.id, nick: ad.nickName, pedidos: Number(ad.recentOrderNum) || 0, taxa: Number(ad.recentExecuteRate) || 0,
      price: parseFloat(ad.price), min: parseFloat(ad.minAmount), max: parseFloat(ad.maxAmount)
    }));
  }
};

// preco do usdt em real na binance, so pra conferir os anuncios (guardado 20s)
// o segundo endereco e o publico da propria binance, pra quando o primeiro bloquear o pais do servidor
const SPOT = ['https://api.binance.com', 'https://data-api.binance.vision'];
const SPOT_VELHO_MS = 6 * 3600000; // se cair, aceita o ultimo preco bom de ate 6h
let spot = { at: 0, p: null };
let ultimo = null;

async function buscarUsdt(fiat) {
  for (const host of SPOT) {
    try {
      const res = await fetch(`${host}/api/v3/ticker/bookTicker?symbol=USDT${fiat}`, { signal: AbortSignal.timeout(4000) });
      const t = await res.json();
      if (Number(t.askPrice) > 0 && Number(t.bidPrice) > 0) {
        ultimo = { buy: Number(t.askPrice), sell: Number(t.bidPrice), at: Date.now() };
        return ultimo;
      }
    } catch { /* tenta o proximo */ }
  }
  if (ultimo && Date.now() - ultimo.at < SPOT_VELHO_MS) return ultimo;
  throw new Error(`sem preço do USDT em ${fiat} para conferir os anúncios`); // melhor sem cotacao do que cotacao errada
}

function precoUsdt(fiat) {
  if (!limite(fiat).longe) return null;
  if (Date.now() - spot.at > 20000) spot = { at: Date.now(), p: buscarUsdt(fiat) };
  return spot.p;
}

const accepts = (ad, fiat) => ad.min <= limite(fiat).minAte && ad.max >= limite(fiat).maxDesde;

// varre as paginas ate achar TOP anuncios bons, devolve o preco e os anuncios usados
async function sidePrice(exchange, fiat, side) {
  let ref = null;
  let pagina1 = [];
  const usdt = await precoUsdt(fiat);
  const longe = usdt ? limite(fiat).longe : OUTLIER;
  const good = [];
  for (let page = 1; page <= PAGES && good.length < TOP; page++) {
    const ads = await PAGE[exchange](fiat, side, page);
    if (page === 1) {
      pagina1 = ads.slice(0, 10);
      ref = ads.length ? (usdt ? usdt[side] : median(pagina1.map(a => a.price))) : null;
    }
    good.push(...ads.filter(a => accepts(a, fiat) && (!ref || Math.abs(a.price / ref - 1) <= longe)));
    if (ads.length < PER_PAGE) break; // acabou os anuncios
  }
  const usados = good.slice(0, TOP);
  if (usados.length) return { price: median(usados.map(a => a.price)), ads: usados, semFiltro: false };
  if (ref === null) throw new Error('nenhum anúncio P2P encontrado');
  if (usdt) return { price: usdt[side], ads: [], semFiltro: false }; // nenhum anuncio bom: usa o proprio preco do usdt
  // ninguem aceita o valor: usa a referencia da pagina 1 mas avisa
  const { minAte, maxDesde } = limite(fiat);
  console.warn(`⚠️  ${exchange} p2p ${fiat} ${side}: nenhum anúncio aceita ${minAte} a ${maxDesde}, usando a pagina 1`);
  if (ref === null) throw new Error('nenhum anúncio P2P encontrado');
  return { price: ref, ads: pagina1, semFiltro: true };
}

async function p2pQuote(exchange, fiat) {
  const [buy, sell] = await Promise.all([sidePrice(exchange, fiat, 'buy'), sidePrice(exchange, fiat, 'sell')]);
  return {
    buy: buy.price, sell: sell.price,
    ads: { buy: buy.ads, sell: sell.ads },
    semFiltro: { buy: buy.semFiltro, sell: sell.semFiltro }
  };
}

module.exports = {
  binanceP2P: (fiat) => p2pQuote('binance', fiat),
  bybitP2P: (fiat) => p2pQuote('bybit', fiat),
  LIMITES
};
