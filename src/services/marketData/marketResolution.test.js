import axios from 'axios';
import { describe, expect, it, vi } from 'vitest';
import {
  getBinanceDefaultSpotSymbols,
  getBinanceSpotWebSocket,
  loadBinanceMarketCatalogs,
  resolveBinanceMarket
} from '../binanceMarkets';
import { loadKrakenMarketCatalogs, resolveKrakenMarket } from '../krakenMarkets';

describe('Binance market resolution', () => {
  it('uses region-aware default spot markets', () => {
    const globalMarkets = getBinanceDefaultSpotSymbols('global');
    const usMarkets = getBinanceDefaultSpotSymbols('us');

    expect(globalMarkets).toContain('XRPBTC');
    expect(globalMarkets).not.toContain('XRPUSD');
    expect(usMarkets).toContain('XRPUSD');
    expect(usMarkets).not.toContain('XRPBTC');
    expect(usMarkets.slice(0, 2)).toEqual(['BTCUSDT', 'ETHBTC']);
  });

  it('selects the correct regional spot WebSocket', () => {
    expect(getBinanceSpotWebSocket('us')).toContain('stream.binance.us');
    expect(getBinanceSpotWebSocket('global')).toContain('stream.binance.com');
  });

  it('accepts compact or separated input against a Binance catalog', () => {
    const market = { displaySymbol: 'XRPUSDT', providerSymbol: 'XRPUSDT' };
    const catalog = new Map([['XRPUSDT', market]]);

    expect(resolveBinanceMarket('xrp/usdt', catalog)).toBe(market);
    expect(resolveBinanceMarket('not-a-market', catalog)).toBeNull();
  });
});

describe('Kraken market resolution', () => {
  it('normalizes BTC aliases to Kraken XBT catalog keys', () => {
    const market = { displaySymbol: 'ETHBTC', providerSymbol: 'ETH/BTC' };
    const catalog = new Map([['ETHXBT', market]]);

    expect(resolveKrakenMarket('ETHBTC', catalog)).toBe(market);
    expect(resolveKrakenMarket('eth/btc', catalog)).toBe(market);
    expect(resolveKrakenMarket('ETHUSD', catalog)).toBeNull();
  });
});

describe('Futures catalog fallback', () => {
  it.each([
    [loadBinanceMarketCatalogs, resolveBinanceMarket, ['BTCUSDT', 'ETHUSDT', 'XRPUSDT', 'SOLUSDT']],
    [loadKrakenMarketCatalogs, resolveKrakenMarket, ['BTCUSD', 'ETHUSD', 'XRPUSD', 'SOLUSD']]
  ])('lists the editable defaults when the futures catalog request fails', async (load, resolve, symbols) => {
    vi.spyOn(axios, 'get')
      .mockResolvedValueOnce({ data: {} })
      .mockRejectedValueOnce(new Error('Futures catalog blocked'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const catalogs = await load();

    expect(catalogs.futuresFallbackSymbols).toEqual(symbols);
    for (const symbol of symbols) {
      expect(resolve(symbol, catalogs.futures)?.displaySymbol).toBe(symbol);
    }
    expect(resolve('DOGEUSD', catalogs.futures)).toBeNull();
  });
});
