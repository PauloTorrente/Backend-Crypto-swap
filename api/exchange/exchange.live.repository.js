// Busca cotações do USDT na Binance e na Bybit e devolve objetos no mesmo formato da tabela
// exchange_rates. Somente leitura: o que vai para o banco é gravado pelo ExchangeService.
//
// buy_rate  = quanto o cliente paga para comprar 1 USDT (ask)
// sell_rate = quanto o cliente recebe ao vender 1 USDT (bid)
// Cada taxa é a média entre as corretoras que responderem.
//
// BRL: anúncios P2P que aceitam valor grande; se nenhuma corretora tiver, volta pro livro spot
// BOB: não existe par spot, então usa anúncios P2P (Binance e Bybit) que aceitam valor grande

const CACHE_MS = 30 * 1000;
const TIMEOUT_MS = 8000;

const CURRENCIES = [
  { currency_code: 'BOB', currency_name: 'Boliviano', rate_type: 'fiat', source: 'p2p' },
  { currency_code: 'BRL', currency_name: 'Real Brasileiro', rate_type: 'fiat', source: 'p2p', fallback: 'spot' },
  { currency_code: 'USDT', currency_name: 'Tether', rate_type: 'base', source: null }
];

async function request(url, body) {
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (!res.ok) throw new Error(`${url} respondeu ${res.status}`);
  return res.json();
}

// --- Spot ---

async function binanceSpot(fiat) {
  const t = await request(`https://api.binance.com/api/v3/ticker/bookTicker?symbol=USDT${fiat}`);
  return { buy: parseFloat(t.askPrice), sell: parseFloat(t.bidPrice) };
}

async function bybitSpot(fiat) {
  const body = await request(`https://api.bybit.com/v5/market/tickers?category=spot&symbol=USDT${fiat}`);
  const t = body.result?.list?.[0];
  if (!t) throw new Error(`Bybit sem par USDT${fiat}`);
  return { buy: parseFloat(t.ask1Price), sell: parseFloat(t.bid1Price) };
}

const { binanceP2P, bybitP2P } = require('./exchange.p2p'); // filtra pela quantidade aceita
const SOURCES = {
  spot: { binance: binanceSpot, bybit: bybitSpot },
  p2p: { binance: binanceP2P, bybit: bybitP2P }
};

// Consulta as duas corretoras e faz a média; se uma falhar, usa só a outra
async function quote(fiat, source) {
  const names = Object.keys(SOURCES[source]);
  const results = await Promise.allSettled(names.map(n => SOURCES[source][n](fiat)));

  const ok = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') ok.push({ exchange: names[i], ...r.value });
    else console.warn(`⚠️  ${names[i]} ${source} ${fiat}: ${r.reason.message}`);
  });
  if (ok.length === 0) throw new Error(`nenhuma corretora retornou cotação para ${fiat}`);

  const avg = key => ok.reduce((sum, q) => sum + q[key], 0) / ok.length;
  return { buy: avg('buy'), sell: avg('sell'), sources: ok };
}

class LiveExchangeRepository {
  constructor() {
    this.cache = null;
    this.cachedAt = 0;
    this.detalhes = {}; // anuncios usados em cada moeda, pro relatorio do bot
  }

  // Guarda a promise (não o resultado) para que chamadas simultâneas compartilhem a mesma busca.
  // cachedAt marca o início da busca, então o cache expira exatamente CACHE_MS depois.
  fetchRows() {
    if (this.cache && Date.now() - this.cachedAt < CACHE_MS) return this.cache;

    this.cachedAt = Date.now();
    this.cache = this.loadRows().catch(err => {
      this.cache = null; // não guarda falha no cache
      throw err;
    });
    return this.cache;
  }

  async loadRows() {
    const now = new Date();
    const rows = await Promise.all(CURRENCIES.map(async ({ source, fallback, ...currency }, i) => {
      let q = { buy: 1, sell: 1, sources: [] };
      let usado = source;
      if (source) {
        try {
          q = await quote(currency.currency_code, source);
        } catch (err) {
          if (!fallback) throw err;
          // p2p sem anuncio nenhum: usa o spot pra nao ficar sem cotacao
          console.warn(`⚠️  ${currency.currency_code} ${source} falhou (${err.message}), usando ${fallback}`);
          q = await quote(currency.currency_code, fallback);
          usado = fallback;
        }
        this.detalhes[currency.currency_code] = q.sources;
        const detail = q.sources.map(s => `${s.exchange} ${s.buy.toFixed(4)}/${s.sell.toFixed(4)}`).join(', ');
        console.log(`💱 ${currency.currency_code} (${usado}): ${detail}`);
      }
      return {
        id: i + 1,
        ...currency,
        buy_rate: q.buy,
        sell_rate: q.sell,
        bank_fee: 0.01,
        platform_fee: 0.01,
        spread: 0,
        last_updated: now,
        // Preço de cada corretora (o que aparece nas linhas 💱); não é coluna de exchange_rates
        sources: q.sources.map(({ exchange, buy, sell }) => ({ exchange, buy, sell }))
      };
    }));

    return rows;
  }

  async getAllRates() {
    try {
      return await this.fetchRows();
    } catch (error) {
      throw new Error(`Falha ao buscar taxas: ${error.message}`);
    }
  }

  async getRateByCurrency(currencyCode) {
    const rows = await this.getAllRates();
    return rows.find(r => r.currency_code === currencyCode.toUpperCase()) || null;
  }

  async getBaseCurrency() {
    const rows = await this.getAllRates();
    return rows.find(r => r.rate_type === 'base') || null;
  }

  readOnly() {
    throw new Error('As taxas vêm da Binance/Bybit e não podem ser editadas manualmente');
  }

  updateRate() { this.readOnly(); }
  createCurrency() { this.readOnly(); }
  deleteCurrency() { this.readOnly(); }
}

module.exports = LiveExchangeRepository;
