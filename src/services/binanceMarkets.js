import axios from 'axios';

export const BINANCE_GLOBAL_SPOT_WS = 'wss://stream.binance.com:9443/stream';
export const BINANCE_US_SPOT_WS = 'wss://stream.binance.us:9443/stream';
export const BINANCE_FUTURES_WS = 'wss://fstream.binance.com/stream';

const BINANCE_GLOBAL_SPOT_MARKETS_URL = 'https://data-api.binance.vision/api/v3/exchangeInfo';
const BINANCE_US_SPOT_MARKETS_URL = 'https://api.binance.us/api/v3/exchangeInfo';
const BINANCE_FUTURES_MARKETS_URL = 'https://fapi.binance.com/fapi/v1/exchangeInfo';

const GLOBAL_SPOT_SYMBOLS = [
  'BTCUSDT', 'ETHBTC', 'ETHUSDT', 'XRPBTC',
  'SOLUSDT', 'XRPUSDT', 'ADABTC', 'ADAUSDT'
];
const US_SPOT_SYMBOLS = [
  'BTCUSDT', 'ETHBTC', 'ETHUSDT', 'XRPUSD',
  'SOLUSDT', 'XRPUSDT', 'ADABTC', 'ADAUSDT'
];
const DEFAULT_FUTURES_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'XRPUSDT', 'SOLUSDT'];

function compactSymbol(value) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function addMarket(catalog, symbol) {
  const normalized = compactSymbol(symbol);
  catalog.set(normalized, { displaySymbol: normalized, providerSymbol: normalized });
}

function createFallbackCatalog(symbols) {
  const catalog = new Map();
  for (const symbol of symbols) addMarket(catalog, symbol);
  return catalog;
}

async function loadCatalog(url, fallbackSymbols, marketFilter, label) {
  const catalog = createFallbackCatalog(fallbackSymbols);
  try {
    const response = await axios.get(url, { timeout: 8000 });
    const symbols = response.data?.symbols;
    if (!Array.isArray(symbols) || !symbols.length) {
      return { catalog, fallback: true };
    }
    for (const market of symbols) {
      if (marketFilter(market)) addMarket(catalog, market.symbol);
    }
    return { catalog, fallback: false };
  } catch (error) {
    console.warn(`Binance ${label} catalog unavailable; using built-in markets.`, error);
    return { catalog, fallback: true };
  }
}

export async function detectBinanceSpotRegion() {
  try {
    const response = await axios.get('/api/region', {
      headers: { Accept: 'application/json' },
      timeout: 3000
    });
    const country = response.data?.country;
    if (country === 'US') return 'us';
    if (/^[A-Z]{2}$/.test(country || '')) return 'global';
    return import.meta.env.DEV ? 'us' : 'global';
  } catch {
    return import.meta.env.DEV ? 'us' : 'global';
  }
}

export function getBinanceSpotWebSocket(region) {
  return region === 'us' ? BINANCE_US_SPOT_WS : BINANCE_GLOBAL_SPOT_WS;
}

export function getBinanceDefaultSpotSymbols(region) {
  return region === 'us' ? [...US_SPOT_SYMBOLS] : [...GLOBAL_SPOT_SYMBOLS];
}

export async function loadBinanceMarketCatalogs(spotRegion = 'global') {
  const [spot, futures] = await Promise.all([
    loadCatalog(
      spotRegion === 'us' ? BINANCE_US_SPOT_MARKETS_URL : BINANCE_GLOBAL_SPOT_MARKETS_URL,
      getBinanceDefaultSpotSymbols(spotRegion),
      market => market.status === 'TRADING' && market.isSpotTradingAllowed !== false,
      'spot'
    ),
    loadCatalog(
      BINANCE_FUTURES_MARKETS_URL,
      DEFAULT_FUTURES_SYMBOLS,
      market => market.status === 'TRADING' && market.contractType === 'PERPETUAL',
      'futures'
    )
  ]);
  return {
    spot: spot.catalog,
    futures: futures.catalog,
    futuresFallbackSymbols: futures.fallback ? [...DEFAULT_FUTURES_SYMBOLS] : []
  };
}

export function resolveBinanceMarket(value, catalog) {
  return catalog.get(compactSymbol(value)) || null;
}
