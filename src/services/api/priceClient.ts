const API_BASE = process.env.NEXT_PUBLIC_PRICE_API_URL || 'http://localhost:3001';

export async function fetchPrices(symbols: string[]): Promise<Record<string, { usd: number }>> {
  try {
    const res = await fetch(
      `${API_BASE}/api/v1/prices?symbols=${symbols.join(',')}&vs_currency=usd`
    );
    if (!res.ok) return {};
    return res.json();
  } catch {
    return {};
  }
}

export async function fetchTokenList(chainId: number) {
  try {
    const res = await fetch(`${API_BASE}/api/v1/tokens/${chainId}`);
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}
