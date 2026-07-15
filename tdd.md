# 多链 DeFi 综合交易与质押平台 — 完整技术设计方案 (TDD)

> 版本：v1.0  
> 关联文档：[prd.md](./prd.md)  
> 最后更新：2026-07-15

---

## 目录

1. [概述](#1-概述)
2. [系统架构](#2-系统架构)
3. [技术栈与工程规范](#3-技术栈与工程规范)
4. [链上与协议集成](#4-链上与协议集成)
5. [前端架构](#5-前端架构)
6. [数据层设计](#6-数据层设计)
7. [核心业务流程](#7-核心业务流程)
8. [交易状态机与异常处理](#8-交易状态机与异常处理)
9. [安全与性能](#9-安全与性能)
10. [部署与环境](#10-部署与环境)
11. [测试策略](#11-测试策略)
12. [里程碑与风险](#12-里程碑与风险)

---

## 1. 概述

### 1.1 背景

本产品旨在构建一个安全、高效、易用的多链 DeFi 平台，为 Web3 用户提供 **Swap（代币兑换）**、**Liquidity Pool（流动性提供）** 和 **Staking（质押挖矿）** 的一站式服务，覆盖 Ethereum、BSC、Polygon 三条 EVM 兼容链。

### 1.2 设计目标

| 目标 | 说明 |
|------|------|
| **读写分离** | 链上写操作经用户钱包签名；历史/聚合数据经 The Graph 与 Multicall 读取 |
| **协议复用** | Swap/LP 对接各链成熟 DEX（Uniswap V2 / PancakeSwap / QuickSwap），降低合约审计成本 |
| **自研差异化** | Staking 模块部署自研 MasterChef 合约，形成平台独有收益入口 |
| **极致 UX** | 统一交易状态机、友好中文错误提示、乐观 UI、网络守卫 |
| **类型安全** | TypeScript strict + Viem ABI 类型推断 + BigInt 全链路 |

### 1.3 范围边界

**In Scope（本期实现）**

- 三链钱包连接（MetaMask / WalletConnect / OKX Wallet）与网络切换
- Swap、LP 添加/移除、我的流动性看板
- 自研 Staking 合约及 Farm 前端模块
- 公共 DEX Subgraph + 自研 Staking Subgraph 双源数据
- 可选 Node.js 价格/Token List 辅助 API

**Out of Scope（本期不做）**

- 自研 DEX Router/Pair/Factory 合约
- 跨链桥（Cross-chain Bridge）
- 限价单、聚合路由（如 1inch 多路径）
- 中心化账户体系与 KYC

### 1.4 术语表

| 术语 | 定义 |
|------|------|
| **Router** | DEX 路由合约，负责 Swap 与 LP 操作的入口 |
| **Pair / LP Token** | 流动性池合约及其代表份额的 ERC20 凭证 |
| **MasterChef** | 多池质押挖矿合约，管理 deposit/withdraw/harvest |
| **Subgraph** | The Graph 索引服务，将链上 Event 转为 GraphQL API |
| **Multicall3** | 批量链上只读调用的标准合约，减少 RPC 往返 |
| **Slippage** | 滑点容忍度，用户可接受的最大价格偏差 |
| **APR/APY** | 年化收益率（APR 不含复利，APY 含复利） |

---

## 2. 系统架构

### 2.1 分层架构

系统采用**读写分离**的去中心化架构，前端作为唯一交互入口：

| 层级 | 职责 | 技术选型 |
|------|------|----------|
| **前端展示层** | UI 渲染、路由、SSR、交易状态机 | Next.js App Router |
| **Web3 中间件层** | ABI 解析、Gas 估算、签名、事件监听 | Wagmi v2 + Viem v2 |
| **链上写层** | 资产转移、Swap、LP、Staking 状态变更 | 现有 DEX Router + 自研 MasterChef |
| **链上读层** | 余额、Quote、Allowance、Pool 储备量 | RPC + Multicall3 |
| **链下索引层** | 历史交易、K 线、TVL、Staking 记录 | The Graph (GraphQL) |
| **辅助 API 层（可选）** | 法币价格缓存、Token List 白名单 | Node.js + Redis |

### 2.2 整体架构图

```mermaid
flowchart TB
    subgraph client [Frontend_NextJS]
        UI[UI_Components]
        Wagmi[Wagmi_Viem_Layer]
        Zustand[Zustand_UI_State]
        RQ[TanStack_Query]
    end

    subgraph write [Write_Path]
        Wallet[User_Wallet]
        RPC[RPC_Providers_Fallback]
        DEXRouter[DEX_Router_Contracts]
        StakingContract[Custom_Staking_Contract]
    end

    subgraph read [Read_Path]
        Multicall[Multicall3_Batch_Read]
        SubgraphDEX[Public_DEX_Subgraphs]
        SubgraphStake[Custom_Staking_Subgraph]
        PriceAPI[Optional_Node_Price_API]
    end

    UI --> Wagmi
    UI --> RQ
    Wagmi -->|"write: swap/approve/stake"| Wallet
    Wallet --> RPC --> DEXRouter
    Wallet --> RPC --> StakingContract
    Wagmi -->|"read: balance/quote/allowance"| Multicall
    RQ --> SubgraphDEX
    RQ --> SubgraphStake
    RQ --> PriceAPI
```

**核心决策**：Swap/LP **不对接自研 Router**，直接调用各链已有 DEX Router；仅 Staking 模块部署自研合约并在 The Graph 上建独立 Subgraph。

### 2.3 三链 DEX 协议映射

| 链 | Chain ID | DEX | Router | Factory | Wrapped Native | Explorer |
|----|----------|-----|--------|---------|----------------|----------|
| Ethereum | 1 | Uniswap V2 | `0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D` | `0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f` | WETH `0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2` | etherscan.io |
| BSC | 56 | PancakeSwap V2 | `0x10ED43C718714eb63d5aA57B78B54704E256024E` | `0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73` | WBNB `0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c` | bscscan.com |
| Polygon | 137 | QuickSwap | `0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff` | `0x5757371414417b8C6CAad45bAeF941aBc7d3Ab32` | WMATIC `0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270` | polygonscan.com |

**公共 DEX Subgraph 端点（示例）**

| 链 | Subgraph URL |
|----|--------------|
| Ethereum | `https://api.thegraph.com/subgraphs/name/uniswap/uniswap-v2` |
| BSC | `https://api.thegraph.com/subgraphs/name/pancakeswap/exchange-v2-bsc` |
| Polygon | `https://api.thegraph.com/subgraphs/name/sameepsi/quickswap06` |

前端通过 `src/config/chains.ts` 统一抽象 `ChainConfig` 结构：

```typescript
interface ChainConfig {
  chainId: number;
  name: string;
  nativeCurrency: { name: string; symbol: string; decimals: number };
  rpcUrls: string[];           // 主 + 备 RPC，供 fallback 使用
  contracts: {
    router: Address;
    factory: Address;
    wrappedNative: Address;
    multicall3: Address;         // 统一 0xcA11bde05977b3631167028862bE2a173976CA11
    masterChef: Address;       // 自研 Staking 合约（部署后填入）
  };
  subgraph: {
    dex: string;
    staking: string;           // 自研 Staking Subgraph
  };
  explorer: string;
  icon: string;
}
```

### 2.4 数据流向

```mermaid
sequenceDiagram
    participant User
    participant Frontend
    participant Wallet
    participant RPC
    participant DEX
    participant Staking
    participant Graph

    User->>Frontend: 输入 Swap 金额
    Frontend->>RPC: Multicall getAmountsOut
    RPC->>DEX: 只读调用
    DEX-->>Frontend: Quote 结果

    User->>Frontend: 点击 Swap
    Frontend->>Wallet: 请求签名
    Wallet->>RPC: 广播交易
    RPC->>DEX: swapExactTokensForTokens
    Frontend->>RPC: waitForTransactionReceipt

    User->>Frontend: 查看历史交易
    Frontend->>Graph: GraphQL 查询 Swap 实体
    Graph-->>Frontend: 历史记录列表
```

---

## 3. 技术栈与工程规范

### 3.1 技术栈选型

#### 前端

| 类别 | 选型 | 版本建议 | 理由 |
|------|------|----------|------|
| 框架 | Next.js (App Router) | 14.x | SSR/SEO、RSC、Edge 部署 |
| UI 库 | React | 18.x | 生态成熟 |
| 语言 | TypeScript | 5.x (strict) | 链上参数类型安全 |
| 样式 | Tailwind CSS + Radix UI | 3.x / latest | 响应式 + 无障碍无头组件 |
| Web3 | Wagmi + Viem | v2 | 性能优于 Ethers.js，Tree-shaking 友好 |
| 钱包 UI | RainbowKit | latest | 内置 MetaMask/WC/OKX 支持 |
| 全局 UI 状态 | Zustand | 4.x | 轻量，无 Provider 嵌套 |
| 异步数据 | TanStack Query | 5.x | 缓存、重试、乐观更新 |
| GraphQL 客户端 | graphql-request | latest | 轻量，配合 React Query |

#### 智能合约

| 类别 | 选型 | 理由 |
|------|------|------|
| 语言 | Solidity | 0.8.20+，内置 overflow 检查 |
| 框架 | Hardhat 或 Foundry | 部署脚本、测试、验证 |
| 安全库 | OpenZeppelin Contracts | ReentrancyGuard、SafeERC20、Ownable |
| 参考实现 | SushiSwap MasterChef | 成熟的 Staking 模式 |

#### 索引服务

| 类别 | 选型 |
|------|------|
| Subgraph | The Graph Studio + graph-cli |
| 映射语言 | AssemblyScript (graph-ts) |

#### 可选辅助 API

| 类别 | 选型 |
|------|------|
| 运行时 | Node.js 20 LTS |
| 框架 | Fastify |
| 缓存 | Redis（生产）/ 内存 Map（开发） |
| 价格源 | CoinGecko API |

### 3.2 工程规范

#### TypeScript

- `tsconfig.json` 开启 `strict: true`、`noUncheckedIndexedAccess: true`
- 禁止使用 `any`；链上地址使用 Viem 的 `Address` 类型
- ABI 文件使用 `as const satisfies Abi` 导出，获得完整类型推断

#### 代码组织

- 页面组件（`app/`）仅负责布局与数据编排，业务逻辑下沉至 `hooks/`
- 链上交互逻辑不得直接写在 JSX 中
- 所有金额字段在内存中表示为 `bigint`，仅在渲染层转为 `string`

#### Git 分支策略

- `main`：生产环境
- `develop`：集成测试
- `feature/*`：功能分支
- `release/*`：预发布

#### 提交规范

采用 Conventional Commits：`feat:`、`fix:`、`docs:`、`refactor:`、`test:`、`chore:`

---

## 4. 链上与协议集成

### 4.1 DEX 协议集成（Swap / LP）

前端通过各链 Router 合约的标准 Uniswap V2 接口完成 Swap 与 LP 操作，无需部署自有 DEX 合约。

#### 4.1.1 核心 Router 方法

| 方法 | 用途 | 关键参数 |
|------|------|----------|
| `getAmountsOut(amountIn, path)` | 获取兑换报价 | path: `Address[]` |
| `swapExactTokensForTokens` | 精确输入 Swap | amountIn, amountOutMin, path, to, deadline |
| `swapExactETHForTokens` | Native → Token | value = amountIn |
| `swapExactTokensForETH` | Token → Native | amountIn, amountOutMin, path, to, deadline |
| `addLiquidity` | 添加流动性 | tokenA, tokenB, amountADesired, amountBDesired, amountAMin, amountBMin, to, deadline |
| `removeLiquidity` | 移除流动性 | tokenA, tokenB, liquidity, amountAMin, amountBMin, to, deadline |
| `quote(amountA, reserveA, reserveB)` | 本地比例计算辅助 | 可通过 Pair.getReserves 获取 |

#### 4.1.2 ERC20 交互方法

| 方法 | 用途 |
|------|------|
| `balanceOf(account)` | 查询代币余额 |
| `allowance(owner, spender)` | 查询授权额度 |
| `approve(spender, amount)` | 授权 Router 或 MasterChef |
| `decimals()` / `symbol()` / `name()` | 代币元数据 |

#### 4.1.3 Pair 合约只读方法

| 方法 | 用途 |
|------|------|
| `getReserves()` | 获取池子储备量 |
| `totalSupply()` | LP Token 总供应量 |
| `token0()` / `token1()` | 池内两种代币地址 |

#### 4.1.4 ABI 管理

所有 ABI 放置于 `src/config/abis/`：

```
src/config/abis/
├── uniswapV2Router.json    # 三链 Router 接口相同
├── uniswapV2Pair.json
├── uniswapV2Factory.json
├── erc20.json
└── masterChef.json         # 自研 Staking
```

导出方式：

```typescript
import routerAbi from './uniswapV2Router.json';
export const UNISWAP_V2_ROUTER_ABI = routerAbi as const satisfies Abi;
```

### 4.2 自研 Staking 合约设计（MasterChef）

#### 4.2.1 设计模式

采用 **MasterChef 变体**（单合约多池），每个 Pool 对应一个 `pid`（Pool ID）。

```mermaid
classDiagram
    class MasterChef {
        +poolLength() uint256
        +poolInfo(pid) PoolInfo
        +userInfo(pid, user) UserInfo
        +pendingReward(pid, user) uint256
        +deposit(pid, amount)
        +withdraw(pid, amount)
        +harvest(pid)
        +emergencyWithdraw(pid)
        +addPool(stakingToken, allocPoint, rewardPerBlock)
        +setRewardPerBlock(amount)
    }

    class PoolInfo {
        +stakingToken: IERC20
        +allocPoint: uint256
        +lastRewardBlock: uint256
        +accRewardPerShare: uint256
        +totalStaked: uint256
    }

    class UserInfo {
        +amount: uint256
        +rewardDebt: uint256
    }

    MasterChef --> PoolInfo
    MasterChef --> UserInfo
```

#### 4.2.2 数据结构

```solidity
struct PoolInfo {
    IERC20 stakingToken;       // 质押代币（ERC20 或 LP Token）
    uint256 allocPoint;        // 分配权重
    uint256 lastRewardBlock;   // 上次更新奖励的区块
    uint256 accRewardPerShare; // 累计每股奖励（精度 1e12）
    uint256 totalStaked;       // 池内总质押量
}

struct UserInfo {
    uint256 amount;            // 用户质押量
    uint256 rewardDebt;        // 奖励债务（用于计算 pending）
}
```

#### 4.2.3 核心接口

```solidity
interface IMasterChef {
    function poolLength() external view returns (uint256);
    function rewardToken() external view returns (IERC20);
    function rewardPerBlock() external view returns (uint256);

    function poolInfo(uint256 pid) external view returns (PoolInfo memory);
    function userInfo(uint256 pid, address user) external view returns (UserInfo memory);
    function pendingReward(uint256 pid, address user) external view returns (uint256);

    function deposit(uint256 pid, uint256 amount) external;
    function withdraw(uint256 pid, uint256 amount) external;
    function harvest(uint256 pid) external;
    function emergencyWithdraw(uint256 pid) external;

    // Admin
    function addPool(IERC20 stakingToken, uint256 allocPoint) external;
    function setAllocPoint(uint256 pid, uint256 allocPoint) external;
    function setRewardPerBlock(uint256 amount) external;
}
```

#### 4.2.4 奖励计算公式

```
accRewardPerShare += (blocksElapsed * rewardPerBlock * allocPoint / totalAllocPoint * 1e12) / totalStaked
pendingReward = user.amount * accRewardPerShare / 1e12 - user.rewardDebt
```

- `deposit`：更新池子 → 结算 pending → 增加质押量 → 更新 rewardDebt
- `withdraw(amount)`：更新池子 → 结算 pending → 减少质押量 → 返还代币
- `harvest`：结算 pending → 转账 rewardToken 给用户
- `withdraw(amount)` 当 amount=0 时等效于仅 harvest（可选实现）

#### 4.2.5 事件定义（供 Subgraph 索引）

```solidity
event Deposit(address indexed user, uint256 indexed pid, uint256 amount);
event Withdraw(address indexed user, uint256 indexed pid, uint256 amount);
event Harvest(address indexed user, uint256 indexed pid, uint256 amount);
event PoolAdded(uint256 indexed pid, address indexed stakingToken, uint256 allocPoint);
event RewardPerBlockUpdated(uint256 oldAmount, uint256 newAmount);
```

#### 4.2.6 安全考量

| 风险 | 缓解措施 |
|------|----------|
| 重入攻击 | `nonReentrant` 修饰符（OpenZeppelin ReentrancyGuard） |
| 整数溢出 | Solidity 0.8+ 内置检查 |
| 不安全 ERC20 | 使用 `SafeERC20.safeTransfer` / `safeTransferFrom` |
| 权限滥用 | `Ownable` 限制 addPool / setRewardPerBlock |
| 紧急退出 | `emergencyWithdraw` 放弃 pending reward 仅取本金 |

#### 4.2.7 部署策略

- 三链各部署一份 MasterChef 实例（相同源码，独立地址）
- 部署前需向合约预存足够的 `rewardToken` 作为挖矿奖励
- 通过 `addPool` 添加支持的质押池（单币池 + LP 池）
- 部署后在 Etherscan/BscScan/PolygonScan 开源验证

---

## 5. 前端架构

### 5.1 目录结构

```
defi-platform/
├── src/
│   ├── app/                          # Next.js App Router
│   │   ├── layout.tsx                # 根布局：Providers 注入
│   │   ├── page.tsx                  # SSR 首页（营销/SEO）
│   │   ├── swap/
│   │   │   └── page.tsx
│   │   ├── pool/
│   │   │   ├── page.tsx              # 添加流动性
│   │   │   └── my/page.tsx           # 我的流动性
│   │   └── farm/
│   │       └── page.tsx
│   ├── components/
│   │   ├── layout/
│   │   │   ├── Header.tsx            # 导航 + 钱包按钮 + 链切换
│   │   │   └── Footer.tsx
│   │   ├── wallet/
│   │   │   ├── ConnectButton.tsx
│   │   │   ├── NetworkSwitcher.tsx
│   │   │   └── NetworkGuard.tsx      # 网络不匹配遮罩
│   │   ├── swap/
│   │   │   ├── SwapForm.tsx
│   │   │   ├── TokenSelect.tsx
│   │   │   ├── SlippageSettings.tsx
│   │   │   └── SwapConfirmModal.tsx
│   │   ├── pool/
│   │   │   ├── AddLiquidityForm.tsx
│   │   │   ├── RemoveLiquidityForm.tsx
│   │   │   └── LiquidityPositionCard.tsx
│   │   ├── farm/
│   │   │   ├── PoolList.tsx
│   │   │   ├── StakeForm.tsx
│   │   │   └── HarvestButton.tsx
│   │   └── common/
│   │       ├── TransactionToast.tsx
│   │       ├── LoadingSpinner.tsx
│   │       └── TokenAmountInput.tsx
│   ├── config/
│   │   ├── chains.ts
│   │   ├── wagmi.ts
│   │   ├── abis/
│   │   └── tokens/                   # 各链默认 Token List JSON
│   ├── hooks/
│   │   ├── useSwapQuote.ts
│   │   ├── useAllowance.ts
│   │   ├── useApprove.ts
│   │   ├── useSwap.ts
│   │   ├── useAddLiquidity.ts
│   │   ├── useRemoveLiquidity.ts
│   │   ├── usePoolData.ts
│   │   ├── useFarmData.ts
│   │   ├── useStake.ts
│   │   ├── useHarvest.ts
│   │   └── useTransaction.ts         # 统一交易状态机
│   ├── lib/
│   │   ├── bigint.ts
│   │   ├── slippage.ts
│   │   ├── errors.ts
│   │   ├── explorer.ts               # 区块浏览器链接生成
│   │   └── constants.ts
│   ├── stores/
│   │   └── uiStore.ts
│   ├── services/
│   │   ├── graphql/
│   │   │   ├── dexClient.ts
│   │   │   ├── stakingClient.ts
│   │   │   └── queries/
│   │   └── api/
│   │       └── priceClient.ts
│   └── providers/
│       ├── WagmiProvider.tsx
│       └── QueryProvider.tsx
├── contracts/                        # 自研 Staking 合约
│   ├── MasterChef.sol
│   ├── scripts/deploy.ts
│   └── test/MasterChef.test.ts
├── subgraph/                         # Staking Subgraph
│   ├── schema.graphql
│   ├── subgraph.yaml
│   └── src/mapping.ts
├── api/                              # 可选 Node.js 辅助服务
│   └── src/
│       ├── routes/prices.ts
│       └── routes/tokens.ts
├── package.json
├── tsconfig.json
├── tailwind.config.ts
└── next.config.js
```

### 5.2 Provider 注入层级

```mermaid
flowchart TD
    RootLayout[RootLayout]
    QueryProvider[TanStack_QueryProvider]
    WagmiProvider[WagmiProvider]
    RainbowKitProvider[RainbowKitProvider]
    NetworkGuard[NetworkGuard]
    Pages[Page_Components]

    RootLayout --> QueryProvider
    QueryProvider --> WagmiProvider
    WagmiProvider --> RainbowKitProvider
    RainbowKitProvider --> NetworkGuard
    NetworkGuard --> Pages
```

### 5.3 Wagmi 配置

```typescript
// src/config/wagmi.ts
import { createConfig, http, fallback } from 'wagmi';
import { mainnet, bsc, polygon } from 'wagmi/chains';
import { connectorsForWallets } from '@rainbow-me/rainbowkit';
import {
  metaMaskWallet,
  walletConnectWallet,
  okxWallet,
} from '@rainbow-me/rainbowkit/wallets';

const connectors = connectorsForWallets(
  [
    {
      groupName: 'Recommended',
      wallets: [metaMaskWallet, walletConnectWallet, okxWallet],
    },
  ],
  { appName: 'DeFi Platform', projectId: process.env.NEXT_PUBLIC_WC_PROJECT_ID! }
);

export const wagmiConfig = createConfig({
  chains: [mainnet, bsc, polygon],
  connectors,
  transports: {
    [mainnet.id]: fallback([
      http(`https://eth-mainnet.g.alchemy.com/v2/${process.env.NEXT_PUBLIC_ALCHEMY_KEY_ETH}`),
      http('https://rpc.ankr.com/eth'),
    ]),
    [bsc.id]: fallback([
      http(`https://bnb-mainnet.g.alchemy.com/v2/${process.env.NEXT_PUBLIC_ALCHEMY_KEY_BSC}`),
      http('https://bsc-dataseed.binance.org'),
    ]),
    [polygon.id]: fallback([
      http(`https://polygon-mainnet.g.alchemy.com/v2/${process.env.NEXT_PUBLIC_ALCHEMY_KEY_POLYGON}`),
      http('https://polygon-rpc.com'),
    ]),
  },
  ssr: true,
});
```

**关键配置说明：**

- `fallback` 传输协议：主 RPC 限流时自动切换备用节点
- `ssr: true`：支持 Next.js 服务端渲染时的链 ID 读取
- RainbowKit 内置 `reconnect` 逻辑 + `localStorage` 持久化连接状态

### 5.4 状态管理分工

| 状态类型 | 管理方式 | 示例 |
|----------|----------|------|
| 钱包连接/链 ID/余额 | Wagmi Hooks | `useAccount`, `useChainId`, `useBalance` |
| 合约只读数据 | Wagmi Hooks + Multicall | `useReadContracts` |
| UI 偏好设置 | Zustand | 滑点、Deadline、选中交易对 |
| 历史/聚合数据 | TanStack Query | Subgraph 查询、价格 API |
| 交易生命周期 | `useTransaction` Hook | 状态机 + Toast |

#### Zustand Store 结构

```typescript
interface UIStore {
  slippageBps: number;              // 默认 50 (= 0.5%)
  transactionDeadline: number;      // 默认 20 分钟
  selectedTokenIn: Token | null;
  selectedTokenOut: Token | null;
  approveInfinite: boolean;         // 是否无限授权
  setSlippage: (bps: number) => void;
  setSelectedTokens: (tokenIn: Token, tokenOut: Token) => void;
}
```

### 5.5 组件树（Swap 页面示例）

```
SwapPage
├── Header
│   ├── Logo
│   ├── NavLinks (Swap / Pool / Farm)
│   ├── NetworkSwitcher
│   └── ConnectButton
├── NetworkGuard
│   └── SwapForm
│       ├── TokenAmountInput (Token In)
│       ├── SwapDirectionButton
│       ├── TokenAmountInput (Token Out)
│       ├── QuoteDetails (Rate, Price Impact, Min Received)
│       ├── GasEstimate
│       ├── SlippageSettings
│       └── ActionButton (Approve / Swap)
└── TransactionToast
```

### 5.6 交易状态机

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> SignPending: userAction
    SignPending --> Idle: userRejected_4001
    SignPending --> Simulating: signed
    Simulating --> Idle: estimateGasFailed
    Simulating --> Broadcasted: txSent
    Broadcasted --> Mining: txHashReceived
    Mining --> Success: receipt.status=1
    Mining --> Reverted: receipt.status=0
    Success --> Idle: reset
    Reverted --> Idle: reset
```

#### 状态枚举

```typescript
enum TxStatus {
  Idle = 'idle',
  SignPending = 'sign_pending',
  Simulating = 'simulating',
  Broadcasted = 'broadcasted',
  Mining = 'mining',
  Success = 'success',
  Reverted = 'reverted',
}

interface TransactionState {
  status: TxStatus;
  hash?: Address;
  error?: AppError;
  action?: 'approve' | 'swap' | 'addLiquidity' | 'removeLiquidity' | 'stake' | 'withdraw' | 'harvest';
}
```

#### useTransaction Hook 职责

1. 封装 `writeContract` → `waitForTransactionReceipt` 完整链路
2. 在 `SignPending` 前调用 `simulateContract` 预检
3. 每个状态变更触发 UI 反馈（Toast / Modal / Explorer 链接）
4. Success 后 `invalidateQueries` 刷新余额和相关数据
5. Reverted 时解析 revert reason 并映射为中文提示

---

## 6. 数据层设计

### 6.1 The Graph 双源策略

| 数据源 | 用途 | 方案 |
|--------|------|------|
| 公共 DEX Subgraph | Swap 历史、K 线、Pool TVL、Recent Transactions | 直接 GraphQL 查询，无需自建 |
| 自研 Staking Subgraph | 矿池 APR 历史、用户质押/领取记录、Staking TVL | 监听 MasterChef 事件，独立部署 |

```mermaid
flowchart LR
    subgraph dex [Public_DEX_Subgraph]
        SwapEntity[Swap]
        PairEntity[Pair]
        TokenEntity[Token]
    end

    subgraph stake [Custom_Staking_Subgraph]
        PoolEntity[Pool]
        UserStakeEntity[UserStake]
        HarvestEntity[HarvestEvent]
        DailyStats[DailyPoolStats]
    end

    Frontend --> dex
    Frontend --> stake
```

### 6.2 Staking Subgraph Schema

```graphql
# subgraph/schema.graphql

type Pool @entity {
  id: ID!                          # pid 字符串
  pid: Int!
  stakingToken: Token!
  allocPoint: BigInt!
  totalStaked: BigInt!
  rewardPerBlock: BigInt!
  accRewardPerShare: BigInt!
  lastRewardBlock: BigInt!
  createdAt: BigInt!
  createdTxHash: Bytes!
  users: [UserStake!]! @derivedFrom(field: "pool")
  harvests: [HarvestEvent!]! @derivedFrom(field: "pool")
  dailyStats: [DailyPoolStats!]! @derivedFrom(field: "pool")
}

type Token @entity {
  id: ID!                          # 合约地址
  symbol: String!
  name: String!
  decimals: Int!
}

type UserStake @entity {
  id: ID!                          # "{pid}-{userAddress}"
  pool: Pool!
  user: User!
  amount: BigInt!
  rewardDebt: BigInt!
  lastUpdatedAt: BigInt!
}

type User @entity {
  id: ID!                          # 钱包地址
  stakes: [UserStake!]! @derivedFrom(field: "user")
  harvests: [HarvestEvent!]! @derivedFrom(field: "user")
}

type HarvestEvent @entity {
  id: ID!                          # txHash-logIndex
  pool: Pool!
  user: User!
  amount: BigInt!
  timestamp: BigInt!
  txHash: Bytes!
  blockNumber: BigInt!
}

type DepositEvent @entity {
  id: ID!
  pool: Pool!
  user: User!
  amount: BigInt!
  timestamp: BigInt!
  txHash: Bytes!
}

type WithdrawEvent @entity {
  id: ID!
  pool: Pool!
  user: User!
  amount: BigInt!
  timestamp: BigInt!
  txHash: Bytes!
}

type DailyPoolStats @entity {
  id: ID!                          # "{pid}-{YYYY-MM-DD}"
  pool: Pool!
  date: String!
  tvl: BigInt!
  dailyRewards: BigInt!
  apr: BigDecimal!                  # 年化收益率
}
```

### 6.3 核心 GraphQL 查询示例

#### 查询用户 Staking 历史

```graphql
query UserStakingHistory($user: ID!, $first: Int = 20) {
  harvests(
    where: { user: $user }
    orderBy: timestamp
    orderDirection: desc
    first: $first
  ) {
    id
    amount
    timestamp
    txHash
    pool {
      pid
      stakingToken { symbol decimals }
    }
  }
}
```

#### 查询 DEX 最近交易

```graphql
query RecentSwaps($first: Int = 50) {
  swaps(
    orderBy: timestamp
    orderDirection: desc
    first: $first
  ) {
    id
    transaction { id timestamp }
    pair { token0 { symbol } token1 { symbol } }
    amount0In
    amount1In
    amount0Out
    amount1Out
    amountUSD
  }
}
```

#### 查询 Pool APR 历史曲线

```graphql
query PoolAprHistory($poolId: ID!, $days: Int = 30) {
  dailyPoolStats(
    where: { pool: $poolId }
    orderBy: date
    orderDirection: desc
    first: $days
  ) {
    date
    tvl
    apr
    dailyRewards
  }
}
```

### 6.4 可选 Node.js 辅助 API

#### 6.4.1 服务架构

```
api/
├── src/
│   ├── index.ts              # Fastify 入口
│   ├── routes/
│   │   ├── prices.ts         # GET /api/v1/prices
│   │   └── tokens.ts         # GET /api/v1/tokens/:chainId
│   ├── services/
│   │   ├── coingecko.ts      # 价格抓取 + 缓存
│   │   └── tokenList.ts      # Token List 合并
│   └── middleware/
│       └── rateLimit.ts
├── package.json
└── Dockerfile
```

#### 6.4.2 API 接口定义

**GET /api/v1/prices**

```
Query: symbols=ETH,USDT,BNB&vs_currency=usd
Response: {
  "ETH": { "usd": 3500.12, "usd_24h_change": 2.5 },
  "USDT": { "usd": 1.0, "usd_24h_change": 0.01 }
}
Cache: TTL 60s (Redis / 内存)
```

**GET /api/v1/tokens/:chainId**

```
Response: {
  "name": "DeFi Platform Token List",
  "timestamp": "2026-07-15T00:00:00Z",
  "version": { "major": 1, "minor": 0, "patch": 0 },
  "tokens": [
    {
      "chainId": 1,
      "address": "0x...",
      "symbol": "USDT",
      "name": "Tether USD",
      "decimals": 6,
      "logoURI": "https://..."
    }
  ]
}
```

**设计约束：**

- 不承载任何链上写操作
- 不存储或管理私钥
- 不替代 The Graph 的链上数据查询职责

### 6.5 TanStack Query 缓存策略

| 数据类型 | Query Key 示例 | staleTime | refetchInterval | 备注 |
|----------|---------------|-----------|-----------------|------|
| 代币余额 | `['balance', chainId, address, token]` | 10s | — | 交易成功后 invalidate |
| Swap Quote | `['quote', chainId, tokenIn, tokenOut, amountIn]` | 5s | 12s | 输入变化时 debounce 300ms |
| Allowance | `['allowance', chainId, owner, token, spender]` | 10s | — | Approve 成功后 invalidate |
| 矿池列表 | `['farmPools', chainId]` | 30s | 60s | Multicall 批量读取 |
| Pending Reward | `['pendingReward', chainId, pid, user]` | 10s | 30s | Harvest 乐观更新 |
| DEX 历史 | `['swaps', chainId, first]` | 30s | — | Subgraph 数据源 |
| 法币价格 | `['prices', symbols]` | 60s | 60s | 辅助 API |

#### 乐观更新示例（Harvest）

```typescript
const harvestMutation = useMutation({
  mutationFn: harvestFn,
  onMutate: async ({ pid }) => {
    await queryClient.cancelQueries({ queryKey: ['pendingReward', chainId, pid, address] });
    const previous = queryClient.getQueryData(['pendingReward', chainId, pid, address]);
    queryClient.setQueryData(['pendingReward', chainId, pid, address], 0n);
    return { previous };
  },
  onError: (_err, _vars, context) => {
    queryClient.setQueryData(
      ['pendingReward', chainId, pid, address],
      context?.previous
    );
  },
  onSettled: () => {
    queryClient.invalidateQueries({ queryKey: ['pendingReward', chainId, pid, address] });
  },
});
```

---

## 7. 核心业务流程

### 7.1 钱包连接与多链切换

```mermaid
sequenceDiagram
    participant User
    participant Frontend
    participant RainbowKit
    participant Wallet

    User->>Frontend: 点击「连接钱包」
    Frontend->>RainbowKit: 打开钱包选择 Modal
    User->>RainbowKit: 选择 MetaMask
    RainbowKit->>Wallet: eth_requestAccounts
    Wallet-->>RainbowKit: 返回 address
    RainbowKit-->>Frontend: useAccount 更新

    User->>Frontend: 切换至 BSC
    Frontend->>Wallet: wallet_switchEthereumChain (0x38)
    alt 链未添加
        Wallet->>Frontend: 4902 error
        Frontend->>Wallet: wallet_addEthereumChain (BSC params)
    end
    Wallet-->>Frontend: chainId 更新
    Frontend->>Frontend: 刷新 Token List / 合约地址
```

**实现要点：**

1. RainbowKit `ConnectButton` 提供连接/断开/账户展示
2. `NetworkSwitcher` 组件调用 `useSwitchChain` 切换网络
3. 页面刷新后 Wagmi `reconnect` 自动恢复连接（localStorage 持久化）
4. 不支持的网络（如 Bitcoin）触发 `NetworkGuard` 全局遮罩

### 7.2 Swap 流程

```mermaid
sequenceDiagram
    participant User
    participant SwapForm
    participant useSwapQuote
    participant useAllowance
    participant useTransaction
    participant Router

    User->>SwapForm: 输入 amountIn, 选择 Token A → B
    SwapForm->>useSwapQuote: 请求 Quote
    useSwapQuote->>Router: getAmountsOut(amountIn, path)
    Router-->>SwapForm: amountOut, priceImpact

    SwapForm->>useAllowance: 检查 allowance
    alt allowance < amountIn
        SwapForm->>User: 显示「Approve」按钮
        User->>useTransaction: 点击 Approve
        useTransaction->>Router: ERC20.approve(router, amount)
        useTransaction-->>SwapForm: Approve Success
    end

    User->>useTransaction: 点击 Swap
    useTransaction->>Router: simulateContract(swapExactTokensForTokens)
    alt 模拟失败
        useTransaction-->>User: 「交易可能失败，请调高滑点或检查流动性」
    else 模拟成功
        useTransaction->>Router: swapExactTokensForTokens
        useTransaction-->>User: Toast + Explorer 链接
        useTransaction-->>SwapForm: Success → 刷新余额
    end
```

**详细步骤：**

1. **Quote 计算**
   - 用户输入 `amountIn`（debounce 300ms 后触发）
   - 构建 `path`: 若 Token 间无直接 Pair，插入 `wrappedNative` 作为中间路由
   - 调用 Router `getAmountsOut(amountIn, path)` 获取 `amountOut`
   - 计算 Price Impact: `(amountIn / reserveIn) * 100`
   - 计算 `amountOutMin = amountOut * (10000 - slippageBps) / 10000`

2. **授权检查**
   - 若 Token In 为 Native（ETH/BNB/MATIC），跳过 Approve
   - 调用 `allowance(user, router)` ，不足则显示 Approve 按钮
   - 支持精确授权（`= amountIn`）和无限授权（`= MaxUint256`）

3. **Gas 预估**
   - 调用 `estimateGas` 或 `simulateContract`
   - 失败则禁用 Swap 按钮并展示原因
   - 成功则展示预估 Gas 费用（`gasLimit * gasPrice` 转法币）

4. **发起 Swap**
   - 参数: `amountIn`, `amountOutMin`, `path`, `to=userAddress`, `deadline=now+20min`
   - 监听 Receipt，Success 后 invalidate 余额 Query

### 7.3 流动性池流程

#### 7.3.1 添加流动性

```mermaid
sequenceDiagram
    participant User
    participant AddLiqForm
    participant Factory
    participant Router

    User->>AddLiqForm: 输入 TokenA / TokenB 数量
    AddLiqForm->>Factory: getPair(tokenA, tokenB)
    alt Pair 不存在
        AddLiqForm-->>User: 提示「首次添加需创建池子」
    end
    AddLiqForm->>AddLiqForm: 按比例计算 TokenB 数量
    User->>AddLiqForm: 确认添加
    AddLiqForm->>Router: addLiquidity(tokenA, tokenB, amountADesired, amountBDesired, amountAMin, amountBMin, to, deadline)
    Router-->>User: 获得 LP Token
```

- `amountAMin = amountADesired * (10000 - slippageBps) / 10000`
- 两种 Token 均需提前 Approve Router

#### 7.3.2 移除流动性

1. 用户选择 LP Token 和移除比例（25% / 50% / 75% / 100%）
2. Approve LP Token → Router（若未授权）
3. 调用 `removeLiquidity(tokenA, tokenB, liquidity, amountAMin, amountBMin, to, deadline)`
4. 获得两种底层 Token + 累积手续费份额

#### 7.3.3 我的流动性看板

通过 Multicall 批量读取：

```
对于每个用户持有的 LP Token:
  1. LP.balanceOf(user)           → 用户 LP 余额
  2. Pair.getReserves()            → 池子储备
  3. Pair.totalSupply()            → LP 总供应
  4. 用户份额 = balance / totalSupply
  5. 用户 TokenA = reserve0 * 份额
  6. 用户 TokenB = reserve1 * 份额
  7. 预估 USD 价值 = TokenA * priceA + TokenB * priceB
```

### 7.4 Staking 流程

```mermaid
sequenceDiagram
    participant User
    participant FarmPage
    participant useFarmData
    participant useStake
    participant MasterChef

    FarmPage->>useFarmData: 加载矿池列表
    useFarmData->>MasterChef: Multicall(poolInfo x N, pendingReward x N)
    MasterChef-->>FarmPage: 渲染 PoolList (APR, TVL, 待领取)

    User->>FarmPage: 输入质押数量, 点击 Stake
    FarmPage->>FarmPage: Approve stakingToken → MasterChef
    FarmPage->>useStake: deposit(pid, amount)
    useStake->>MasterChef: deposit(pid, amount)
    MasterChef-->>FarmPage: Success → 刷新 userInfo

    User->>FarmPage: 点击 Harvest
    FarmPage->>MasterChef: harvest(pid)
    Note over FarmPage: 乐观 UI: pendingReward 归零
    MasterChef-->>FarmPage: 奖励到账 → 刷新余额
```

**矿池 APR 计算（前端展示）：**

```
dailyRewards = rewardPerBlock * blocksPerDay * allocPoint / totalAllocPoint
apr = (dailyRewards * rewardTokenPrice * 365) / (totalStaked * stakingTokenPrice) * 100
```

---

## 8. 交易状态机与异常处理

### 8.1 状态机完整定义

| 状态 | UI 表现 | 转换条件 |
|------|---------|----------|
| `Idle` | 正常按钮（Swap / Approve / Stake） | 初始 / 完成后重置 |
| `SignPending` | 按钮 Loading + 「请在钱包中确认」 | 唤起钱包签名 |
| `Simulating` | 按钮 Loading + 「模拟交易中...」 | 签名完成，执行 simulateContract |
| `Broadcasted` | Toast「交易已提交」+ Explorer 链接 | 拿到 txHash |
| `Mining` | Toast Loading + 进度动画 | 等待 Receipt |
| `Success` | Toast 成功 + 余额刷新 | receipt.status = 1 |
| `Reverted` | Toast 失败 + 原因 | receipt.status = 0 或 simulate 失败 |

### 8.2 错误码映射表

| 错误来源 | 原始错误 | 用户提示 |
|----------|----------|----------|
| 钱包拒签 | `UserRejectedRequestError` / code `4001` | 您已取消交易签名 |
| 网络不匹配 | `ChainMismatchError` | 请切换到 {chainName} 网络 |
| 余额不足 | `InsufficientBalanceError` | 余额不足，请检查钱包 |
| Gas 不足 | `InsufficientFundsError` | Gas 费不足，请确保有足够的 {nativeSymbol} |
| 滑点过低 | simulate revert `INSUFFICIENT_OUTPUT_AMOUNT` | 交易可能失败，请调高滑点或检查流动性 |
| 流动性不足 | simulate revert `INSUFFICIENT_LIQUIDITY` | 流动性不足，请减少交易金额 |
| 授权不足 | simulate revert `TRANSFER_FROM_FAILED` | 授权额度不足，请先 Approve |
| 交易过期 | revert `EXPIRED` | 交易已过期，请重新发起 |
| RPC 超时 | `TimeoutError` | 网络连接超时，请稍后重试 |
| 未知错误 | 其他 | 交易失败，请稍后重试（展示 txHash 供排查） |

#### errors.ts 实现结构

```typescript
import { UserRejectedRequestError } from 'viem';

interface AppError {
  code: string;
  message: string;       // 中文用户提示
  originalError?: unknown;
}

function parseContractError(error: unknown): AppError {
  if (error instanceof UserRejectedRequestError) {
    return { code: 'USER_REJECTED', message: '您已取消交易签名' };
  }
  // ... 逐一匹配 revert reason、error code
  return { code: 'UNKNOWN', message: '交易失败，请稍后重试' };
}
```

### 8.3 PRD 边界场景映射

| PRD 场景 (§5) | 检测方式 | 技术实现 |
|---------------|----------|----------|
| 用户拒签 | `UserRejectedRequestError` | 捕获后 Toast 中文提示，状态回 Idle |
| Gas 预估失败 / 即将 Revert | `simulateContract` 抛错 | 禁用提交按钮，展示具体原因 |
| RPC 延迟 / 状态不同步 | Receipt Success 但 balance 未变 | 乐观更新 + `refetchInterval: 3s` 轮询最多 30s |
| 网络切换冲突 | `useChainId()` !== `targetChainId` | `NetworkGuard` 渲染全屏遮罩 + switchChain 按钮 |
| 不支持的网络 | chainId 不在 `[1, 56, 137]` | 遮罩提示「请切换回受支持的网络（以太坊/BSC/Polygon）」 |

### 8.4 NetworkGuard 组件逻辑

```typescript
function NetworkGuard({ children, targetChainId }: Props) {
  const { chainId, isConnected } = useAccount();
  const { switchChain } = useSwitchChain();
  const supportedChainIds = [1, 56, 137];

  if (!isConnected) return <>{children}</>;

  if (!supportedChainIds.includes(chainId!)) {
    return <UnsupportedNetworkOverlay />;
  }

  if (targetChainId && chainId !== targetChainId) {
    return (
      <NetworkMismatchOverlay
        currentChain={chainId}
        targetChain={targetChainId}
        onSwitch={() => switchChain({ chainId: targetChainId })}
      />
    );
  }

  return <>{children}</>;
}
```

---

## 9. 安全与性能

### 9.1 BigInt 全链路规范

**原则：系统内所有涉及金额的计算，严禁使用 JavaScript 原生 `Number`。**

| 阶段 | 处理方式 |
|------|----------|
| 用户输入 | 字符串 → 正则校验 `/^\d*\.?\d*$/` → `parseUnits(input, decimals)` |
| 链上读取 | RPC 返回 `bigint`，直接使用 |
| 计算 | `BigInt` 四则运算，滑点: `(amount * BigInt(10000 - bps)) / 10000n` |
| 渲染 | `formatUnits(value, decimals)` → 千分位格式化字符串 |
| 比较 | `allowance >= amountIn`（bigint 直接比较） |

#### 工具函数

```typescript
// src/lib/bigint.ts
import { parseUnits, formatUnits } from 'viem';

export function toBigInt(value: string, decimals: number): bigint {
  if (!/^\d*\.?\d*$/.test(value) || value === '' || value === '.') {
    throw new Error('Invalid amount input');
  }
  return parseUnits(value, decimals);
}

export function toDisplay(value: bigint, decimals: number, maxDecimals = 6): string {
  const formatted = formatUnits(value, decimals);
  const [int, frac] = formatted.split('.');
  const trimmedFrac = frac?.slice(0, maxDecimals) ?? '';
  return trimmedFrac ? `${int}.${trimmedFrac}` : int;
}

export function applySlippage(amount: bigint, slippageBps: number): bigint {
  return (amount * BigInt(10000 - slippageBps)) / 10000n;
}
```

### 9.2 输入安全

- 金额输入框仅允许数字和小数点
- 最大值校验: 输入不超过 `balanceOf` 返回值
- 防止溢出: 不对 bigint 做 `Number()` 转换
- Token 地址搜索: 校验 `isAddress()` 格式，从链上读取 `symbol()` 确认存在

### 9.3 网络守卫

见 §8.4 NetworkGuard 组件。额外措施：

- 每笔 Write 操作前断言 `chainId === targetChainId`
- Wagmi `writeContract` 传入 explicit `chainId` 参数
- URL 路由携带链信息: `/swap?chain=bsc`

### 9.4 性能优化

| 优化项 | 方案 | 预期效果 |
|--------|------|----------|
| RPC 批量读 | Multicall3 via `useReadContracts` | N 次请求 → 1 次 |
| RPC 降级 | `fallback` transport | 主节点限流无感知切换 |
| Quote 防抖 | 输入 debounce 300ms | 减少 80% 无效 RPC |
| Query 缓存 | TanStack Query staleTime | 避免重复 Subgraph 请求 |
| 代码分割 | Next.js dynamic import | Farm 页/Chart 按需加载 |
| 图片优化 | Next.js Image + Token Logo CDN | 减少 LCP |
| SSR | 首页 RSC 渲染静态内容 | 首屏 < 2s, SEO 友好 |

### 9.5 SSR 与 SEO 策略

- **首页** (`app/page.tsx`): Server Component 渲染平台介绍、TVL 概览（从 Subgraph 预取）、支持链列表
- **Swap/Pool/Farm 页**: Client Component（`'use client'`），因需钱包交互
- Meta 标签: `<title>`, `<description>`, Open Graph
- `sitemap.xml` + `robots.txt` 自动生成

### 9.6 响应式设计

| 断点 | 布局策略 |
|------|----------|
| `< 640px` (Mobile) | 单列布局，Token 选择全屏 Modal，大号按钮（min 44px） |
| `640-1024px` (Tablet) | 双列可选，侧边栏折叠 |
| `> 1024px` (Desktop) | 居中卡片（max-width: 480px for Swap） |

**移动端 DApp 浏览器适配：**

- viewport meta: `width=device-width, initial-scale=1, maximum-scale=1`
- 检测 `window.ethereum` 注入，优先使用 Injected Provider
- TokenPocket / MetaMask App 内置浏览器: 避免 popup，使用 deep link

---

## 10. 部署与环境

### 10.1 部署拓扑

```mermaid
flowchart LR
    subgraph chains [EVM_Chains]
        ETH[Ethereum]
        BSC[BSC]
        POLY[Polygon]
    end

    StakingDeploy[Staking_Contract_Deploy] --> ETH
    StakingDeploy --> BSC
    StakingDeploy --> POLY

    SubgraphDeploy[Staking_Subgraph] --> GraphStudio[The_Graph_Studio]

    NextDeploy[NextJS_on_Vercel] --> CDN[Edge_CDN]
    NextDeploy --> RPC
    NextDeploy --> GraphStudio
    NextDeploy --> PriceAPI_Optional[Optional_Price_API]
```

### 10.2 部署清单

| 组件 | 部署目标 | 部署方式 |
|------|----------|----------|
| 前端 (Next.js) | Vercel | Git push 自动部署 |
| Staking 合约 | Ethereum / BSC / Polygon | Hardhat/Foundry deploy script |
| Staking Subgraph | The Graph Studio | `graph deploy` |
| 辅助 API（可选） | Railway / Fly.io / Docker | Dockerfile + CI/CD |
| 合约验证 | Etherscan / BscScan / PolygonScan | `hardhat verify` |

### 10.3 环境变量

#### 前端 (.env.local)

```bash
# RPC
NEXT_PUBLIC_ALCHEMY_KEY_ETH=
NEXT_PUBLIC_ALCHEMY_KEY_BSC=
NEXT_PUBLIC_ALCHEMY_KEY_POLYGON=

# WalletConnect
NEXT_PUBLIC_WC_PROJECT_ID=

# Staking 合约地址（部署后填入）
NEXT_PUBLIC_STAKING_ADDRESS_1=         # Ethereum
NEXT_PUBLIC_STAKING_ADDRESS_56=        # BSC
NEXT_PUBLIC_STAKING_ADDRESS_137=       # Polygon

# Staking Subgraph
NEXT_PUBLIC_STAKING_SUBGRAPH_URL_1=
NEXT_PUBLIC_STAKING_SUBGRAPH_URL_56=
NEXT_PUBLIC_STAKING_SUBGRAPH_URL_137=

# 可选价格 API
NEXT_PUBLIC_PRICE_API_URL=
```

#### 合约部署 (.env)

```bash
DEPLOYER_PRIVATE_KEY=
ETHERSCAN_API_KEY=
BSCSCAN_API_KEY=
POLYGONSCAN_API_KEY=
```

#### Subgraph

```bash
GRAPH_STUDIO_DEPLOY_KEY=
```

#### 辅助 API (.env)

```bash
COINGECKO_API_KEY=
REDIS_URL=                              # 可选
PORT=3001
```

### 10.4 CI/CD 流水线

```yaml
# .github/workflows/ci.yml (示意)
name: CI
on: [push, pull_request]
jobs:
  lint-and-test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/pnpm/action-setup@v2
      - run: pnpm install
      - run: pnpm lint
      - run: pnpm test
      - run: pnpm build

  contract-test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: cd contracts && npm install && npx hardhat test

  deploy-preview:
    needs: [lint-and-test]
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    steps:
      - run: vercel deploy --prebuilt
```

---

## 11. 测试策略

### 11.1 测试分层

```mermaid
flowchart TD
    E2E[E2E_Tests_Playwright] --> Integration[Integration_Tests]
    Integration --> Unit[Unit_Tests_Vitest]
    Contract[Contract_Tests_Hardhat] --> Integration
```

### 11.2 合约测试

| 测试用例 | 验证点 |
|----------|--------|
| `deposit` 正常质押 | 用户余额减少，userInfo.amount 增加 |
| `withdraw` 部分/全额 | 返还正确数量，rewardDebt 更新 |
| `harvest` 领取奖励 | pendingReward 归零，用户收到 rewardToken |
| 多池奖励分配 | allocPoint 变更后奖励比例正确 |
| 重入防护 | 恶意合约回调无法双花 |
| `emergencyWithdraw` | 放弃 reward，仅取回本金 |
| 权限控制 | 非 Owner 无法 addPool / setRewardPerBlock |

### 11.3 前端单元测试

| 模块 | 测试文件 | 覆盖 |
|------|----------|------|
| `lib/bigint.ts` | `bigint.test.ts` | parse/format/溢出/input 校验 |
| `lib/slippage.ts` | `slippage.test.ts` | amountOutMin 计算 |
| `lib/errors.ts` | `errors.test.ts` | 各错误码 → 中文映射 |

### 11.4 集成测试

- 使用 Wagmi `mock` provider 模拟链上响应
- 测试 `useTransaction` 状态机完整流转: Idle → SignPending → ... → Success
- 测试 `useSwapQuote` 在 tokenIn/tokenOut/amount 变化时正确 refetch

### 11.5 E2E 测试

| 场景 | 工具 | 步骤 |
|------|------|------|
| 钱包连接 | Playwright + Anvil | 启动本地链 → 注入测试账户 → 连接 |
| Swap 全流程 | Playwright + Anvil | 部署 Mock Router → Approve → Swap → 验证余额 |
| Stake & Harvest | Playwright + Anvil | 部署 MasterChef → Stake → 快进区块 → Harvest |
| 网络切换 | Playwright | 切换链 → 验证 NetworkGuard 遮罩 |

---

## 12. 里程碑与风险

### 12.1 分阶段交付计划

| 阶段 | 范围 | 交付物 | 验收标准 |
|------|------|--------|----------|
| **P0** | 钱包 + 多链 | Wagmi 配置, RainbowKit, NetworkGuard | 三钱包可连；刷新保持连接；不支持网络遮罩 |
| **P1** | Swap 全流程 | SwapForm, useSwapQuote, useAllowance, useTransaction | Quote/Approve/Swap/Gas 预估/错误处理完整 |
| **P2** | LP 模块 | Add/Remove Liquidity, 我的流动性看板 | Multicall 读 LP 数据；添加/移除成功 |
| **P3** | Staking | MasterChef 合约 + Farm 前端 | 三链部署；Stake/Withdraw/Harvest + 乐观 UI |
| **P4** | 数据索引 | Staking Subgraph + DEX 历史/K 线 | GraphQL 查询秒开；APR 曲线展示 |
| **P5** | 完善 | SSR 首页, 价格 API, E2E 测试 | Lighthouse SEO > 90；E2E 主路径通过 |

### 12.2 技术风险与缓解

| 风险 | 影响 | 概率 | 缓解措施 |
|------|------|------|----------|
| 公共 RPC 限流/不稳定 | Quote 延迟、交易失败 | 高 | fallback 多节点；关键路径用 Alchemy 付费节点 |
| DEX Subgraph 延迟 | 历史数据不准 | 中 | 展示数据时间戳；关键操作以链上读取为准 |
| MasterChef 合约漏洞 | 用户资金损失 | 低 | OpenZeppelin 库；测试覆盖 > 90%；审计 |
| 钱包兼容性问题 | 部分用户无法连接 | 中 | 测试三大钱包 + TP/MM App 内置浏览器 |
| Token 价格源不可用 | 法币展示缺失 | 低 | 降级为仅展示 Token 数量；CoinGecko 缓存 |
| Gas 费波动 | 用户体验差 | 中 | 展示预估 Gas；L2 扩展预留接口 |

### 12.3 PRD 需求覆盖对照

| PRD 章节 | TDD 对应 |
|----------|----------|
| §2.1 统一钱包与多链管理 | §5.3 Wagmi 配置, §5.4 状态管理, §8.4 NetworkGuard |
| §2.2 资产兑换 (Swap) | §4.1 DEX 集成, §7.2 Swap 流程, §8 状态机 |
| §2.3 流动性池 | §7.3 LP 流程, §5.1 pool/ 组件 |
| §2.4 质押挖矿 | §4.2 MasterChef 合约, §7.4 Staking 流程, §6.2 Subgraph |
| §3 用户交互流程 | §7 全部时序图, §5.6 交易状态机 |
| §4 读写分离 | §2 系统架构, §6 数据层 |
| §5 异常处理 | §8 错误码映射, §8.3 边界场景 |
| §6 非功能性需求 | §9 安全与性能, §9.5 SSR, §9.6 响应式 |

---

## 附录 A：Token List 格式

遵循 [Uniswap Token Lists](https://tokenlists.org/) 规范：

```json
{
  "name": "DeFi Platform Default List",
  "timestamp": "2026-07-15T00:00:00.000Z",
  "version": { "major": 1, "minor": 0, "patch": 0 },
  "tags": {},
  "logoURI": "https://defi-platform.example/logo.png",
  "keywords": ["defi", "uniswap", "pancakeswap"],
  "tokens": [
    {
      "chainId": 1,
      "address": "0xdAC17F958D2ee523a2206206994597C13D831ec7",
      "name": "Tether USD",
      "symbol": "USDT",
      "decimals": 6,
      "logoURI": "https://assets.coingecko.com/coins/images/325/small/Tether.png"
    }
  ]
}
```

## 附录 B：Multicall3 地址

Multicall3 在三链上使用相同的 CREATE2 地址：

```
0xcA11bde05977b3631167028862bE2a173976CA11
```

## 附录 C：参考文档

- [Uniswap V2 Documentation](https://docs.uniswap.org/contracts/v2/overview)
- [PancakeSwap Developer Docs](https://docs.pancakeswap.finance/)
- [Wagmi v2 Documentation](https://wagmi.sh)
- [Viem Documentation](https://viem.sh)
- [The Graph Documentation](https://thegraph.com/docs/)
- [RainbowKit Documentation](https://www.rainbowkit.com/docs/introduction)
- [OpenZeppelin Contracts](https://docs.openzeppelin.com/contracts/)
