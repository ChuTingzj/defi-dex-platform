import Fastify from 'fastify';
import tokens1 from '../../src/config/tokens/1.json';
import tokens56 from '../../src/config/tokens/56.json';
import tokens137 from '../../src/config/tokens/137.json';

const app = Fastify({ logger: true });
const PORT = parseInt(process.env.PORT || '3001', 10);
const CACHE_TTL = 60_000;

const priceCache = new Map<string, { data: unknown; expires: number }>();

const tokenLists: Record<number, typeof tokens1> = {
  1: tokens1,
  56: tokens56,
  137: tokens137,
};

app.get('/api/v1/prices', async (request) => {
  const { symbols = '', vs_currency = 'usd' } = request.query as {
    symbols?: string;
    vs_currency?: string;
  };

  const symbolList = symbols.split(',').filter(Boolean);
  const cacheKey = `${symbols}-${vs_currency}`;
  const cached = priceCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    return cached.data;
  }

  if (symbolList.length === 0) {
    return {};
  }

  const ids = symbolList.join(',');
  const url = `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=${vs_currency}`;
  const headers: Record<string, string> = {};
  if (process.env.COINGECKO_API_KEY) {
    headers['x-cg-demo-api-key'] = process.env.COINGECKO_API_KEY;
  }

  try {
    const res = await fetch(url, { headers });
    const data = await res.json();
    priceCache.set(cacheKey, { data, expires: Date.now() + CACHE_TTL });
    return data;
  } catch {
    return {};
  }
});

app.get('/api/v1/tokens/:chainId', async (request) => {
  const { chainId } = request.params as { chainId: string };
  const list = tokenLists[parseInt(chainId, 10)];
  if (!list) {
    return { error: 'Unsupported chain' };
  }
  return list;
});

app.listen({ port: PORT, host: '0.0.0.0' }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
