import Link from 'next/link';

export default function HomePage() {
  return (
    <div className="mx-auto max-w-4xl">
      <section className="text-center py-16">
        <h1 className="text-4xl md:text-5xl font-bold mb-4 bg-gradient-to-r from-primary-500 to-blue-400 bg-clip-text text-transparent">
          多链 DeFi 综合平台
        </h1>
        <p className="text-lg text-slate-400 mb-8 max-w-2xl mx-auto">
          在 Ethereum、BSC、Polygon 上无缝 Swap、提供流动性、质押挖矿 — 一站式 Web3 金融体验
        </p>
        <div className="flex flex-wrap justify-center gap-4">
          <Link
            href="/swap"
            className="rounded-xl bg-primary-600 px-8 py-3 font-semibold hover:bg-primary-700 transition-colors"
          >
            开始 Swap
          </Link>
          <Link
            href="/farm"
            className="rounded-xl border border-slate-600 px-8 py-3 font-semibold hover:bg-slate-800 transition-colors"
          >
            质押挖矿
          </Link>
        </div>
      </section>

      <section className="grid md:grid-cols-3 gap-6 py-12">
        {[
          {
            title: 'Swap',
            desc: '对接 Uniswap V2 / PancakeSwap / QuickSwap，实时报价与滑点保护',
            href: '/swap',
          },
          {
            title: 'Liquidity',
            desc: '添加或移除流动性，查看 LP 持仓与份额',
            href: '/pool',
          },
          {
            title: 'Farm',
            desc: '质押代币或 LP 获取挖矿奖励，一键 Harvest',
            href: '/farm',
          },
        ].map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="rounded-2xl bg-slate-800/50 border border-slate-700 p-6 hover:border-primary-500/50 transition-colors"
          >
            <h2 className="text-xl font-semibold mb-2">{item.title}</h2>
            <p className="text-sm text-slate-400">{item.desc}</p>
          </Link>
        ))}
      </section>

      <section className="py-12 text-center">
        <h2 className="text-2xl font-semibold mb-6">支持的网络</h2>
        <div className="flex justify-center gap-6">
          {['Ethereum', 'BSC', 'Polygon'].map((chain) => (
            <div
              key={chain}
              className="rounded-xl bg-slate-800 px-6 py-3 text-sm font-medium border border-slate-700"
            >
              {chain}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
