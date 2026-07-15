# DeFi Platform

多链 DeFi 综合交易与质押平台 — 支持 Ethereum、BSC、Polygon 上的 Swap、流动性提供与质押挖矿。

## 功能

- **Swap**: 对接 Uniswap V2 / PancakeSwap / QuickSwap，实时报价、滑点保护、Approve 流程
- **Liquidity**: 添加/移除流动性，我的 LP 看板
- **Farm**: 自研 MasterChef 质押合约，Stake / Withdraw / Harvest
- **Wallet**: MetaMask、WalletConnect、OKX Wallet，三链切换，NetworkGuard

## 技术栈

- Next.js 14 (App Router) + TypeScript + Tailwind CSS
- Wagmi v2 + Viem v2 + RainbowKit
- Zustand + TanStack Query
- Hardhat (MasterChef 合约)
- The Graph (Staking Subgraph)
- Fastify (可选价格 API)

## 快速开始

### 1. 安装依赖

```bash
pnpm install
```

### 2. 配置环境变量

```bash
cp .env.example .env.local
```

必填项：
- `NEXT_PUBLIC_WC_PROJECT_ID` — 从 [WalletConnect Cloud](https://cloud.walletconnect.com) 获取

可选项：
- `NEXT_PUBLIC_ALCHEMY_KEY_*` — RPC 节点（不填则使用公共节点）
- `NEXT_PUBLIC_STAKING_ADDRESS_*` — 部署 MasterChef 后填入

### 3. 启动开发服务器

```bash
pnpm dev
```

访问 http://localhost:3000

### 4. 合约测试

```bash
pnpm compile
pnpm test:contracts
```

### 5. 单元测试

```bash
pnpm test
```

### 6. 可选价格 API

```bash
cd api && pnpm install && pnpm dev
```

## 项目结构

```
src/           # Next.js 前端
contracts/     # MasterChef 智能合约
subgraph/      # Staking Subgraph
api/           # 可选价格/Token List API
```

## 部署

- **前端**: Vercel (`pnpm build`)
- **合约**: Hardhat deploy → Etherscan 验证
- **Subgraph**: `graph deploy` via The Graph Studio

## 文档

- [产品需求 (PRD)](./prd.md)
- [技术设计 (TDD)](./tdd.md)
