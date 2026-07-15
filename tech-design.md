# 多链 DeFi 综合交易与质押平台 — 完整技术设计方案

| 项 | 内容 |
|---|---|
| 文档版本 | v1.0 |
| 对齐文档 | [prd.md](prd.md)、[tdd.md](tdd.md) |
| 状态 | 可落地实现规格（Implementation-Ready） |
| 范围 | 前端 Web、Off-chain API、The Graph Subgraph、智能合约接口边界、部署与验收 |

---

## 1. 文档信息与范围

### 1.1 产品目标（对齐 PRD）

打造多链（Ethereum / BSC / Polygon）一站式 DeFi 平台，覆盖：

- 统一钱包与多链管理
- 资产兑换（Swap）
- 流动性提供（Liquidity）
- 质押挖矿（Staking / Farming）

### 1.2 范围边界

| 包含 | 不包含 |
|------|--------|
| 前端应用实现规格（目录、路由、状态机、Hooks、组件） | 自研 AMM 做市曲线算法实现 |
| Off-chain API（Token List、USD 价格缓存）完整接口字段 | 中心化订单簿 / CEX 撮合 |
| The Graph Subgraph 实体与 Query 约定 | 非 EVM 链（Bitcoin 等） |
| 合约联调接口：Uniswap V2 风格 Router/Pair + 标准 Staking | Solidity 源码编写与审计报告 |
| 环境变量、部署拓扑、PRD 验收清单 | 法币出入金、KYC |

### 1.3 合约风格约定

- **DEX**：Uniswap V2 风格 `Factory` + `Pair` + `Router02`
- **Staking**：单质押代币 / LP Token → 奖励代币的标准 Farming 合约（MasterChef 风格精简接口）
- 前端以 ABI + 多链地址注册表联调，不依赖合约源码目录

### 1.4 设计原则

1. **读写分离**：写操作必须经用户钱包签名上链；历史与聚合数据走 Subgraph；法币价与白名单走 Off-chain API；实时余额/报价走 Multicall RPC。
2. **数值安全**：金额全链路 `bigint`，禁止业务路径使用 `number` 运算。
3. **多链隔离**：一切读/写绑定当前 `chainId`；网络不匹配时阻断核心交互。
4. **可观测交易生命周期**：统一交易状态机，覆盖签名、广播、确认、失败回滚。

---

## 2. 系统整体架构

### 2.1 五层架构

| 层级 | 组件 | 职责 |
|------|------|------|
| 前端展示层 | Next.js App Router | SSR 首页、页面路由、UI、交易状态机、乐观更新 |
| Web3 中间层 | Wagmi v2 + Viem v2 + RainbowKit | 钱包连接、ABI 调用、Gas 估算、收据监听 |
| Off-chain API | Node.js + Fastify + Redis | Token List、USD 价格缓存、健康检查 |
| 索引读层 | The Graph Subgraph | 历史 Swap、TVL、K 线聚合、用户仓位索引 |
| 链上写层 | Router / Pair / ERC20 / Staking | 资产转移、流动性、质押与奖励结算 |

```mermaid
flowchart LR
  User[UserWallet] --> FE[NextjsFrontend]
  FE -->|write_tx| RPC[EVM_RPC]
  FE -->|read_multicall| RPC
  FE -->|graphql| Graph[TheGraphSubgraph]
  FE -->|rest| API[OffchainAPI]
  API -->|cache_ttl| Redis[(Redis)]
  API -->|fetch_prices| CG[CoinGecko]
  Graph -->|index_events| Chain[SmartContracts]
  RPC --> Chain
```

### 2.2 数据读写路径

| 数据类型 | 来源 | 刷新策略 |
|----------|------|----------|
| 余额、Allowance、报价、Gas | RPC Multicall / `estimateGas` | 输入防抖 300ms；区块确认后 invalidate |
| Token 白名单、搜索 | `GET /v1/tokens*` | TanStack Query `staleTime: 5m` |
| USD 价格 | `GET /v1/prices` | `staleTime: 60s` |
| 历史成交、TVL、K 线、我的仓位索引 | Subgraph GraphQL | `staleTime: 15s`；tx Success 后强制 refetch |
| 交易确认 | `useWaitForTransactionReceipt` | 拿到 receipt 后触发相关 query invalidate |

### 2.3 多链地址注册表

每条链维护独立合约地址与浏览器配置，前端通过 `chainId` 索引：

```ts
// apps/web/src/config/contracts/types.ts
export type ChainContracts = {
  chainId: 1 | 56 | 137
  router: `0x${string}`
  factory: `0x${string}`
  multicall3: `0x${string}`
  weth: `0x${string}` // WETH / WBNB / WMATIC
  staking: `0x${string}`
  rewardToken: `0x${string}`
  explorerTxUrl: string // e.g. https://etherscan.io/tx/
}
```

文件布局：

```
apps/web/src/config/contracts/
  types.ts
  1.ts      # Ethereum
  56.ts     # BSC
  137.ts    # Polygon
  index.ts  # getContracts(chainId)
```

---

## 3. 前端技术设计

### 3.1 技术栈与版本约束

| 类别 | 选型 | 版本约束 |
|------|------|----------|
| 框架 | Next.js (App Router) | `^14.2` |
| UI | React | `^18.3` |
| 语言 | TypeScript | `^5.4`，`strict: true` |
| 样式 | Tailwind CSS + Radix UI | Tailwind `^3.4` |
| Web3 | wagmi / viem / @rainbow-me/rainbowkit | wagmi `^2`，viem `^2`，rainbowkit `^2` |
| 服务端状态 | @tanstack/react-query | `^5` |
| UI 状态 | zustand | `^4` |
| GraphQL 客户端 | graphql + graphql-request | 最新稳定版 |
| 包管理 | pnpm workspace monorepo | pnpm `^9` |

钱包支持（RainbowKit connectors）：MetaMask、WalletConnect v2、OKX Wallet。

### 3.2 Monorepo 目录结构

```
defi-platform/
├── apps/
│   ├── web/                          # Next.js 前端
│   │   ├── app/
│   │   │   ├── layout.tsx            # Providers + NetworkGuard
│   │   │   ├── page.tsx              # 首页 SSR
│   │   │   ├── swap/page.tsx
│   │   │   ├── liquidity/
│   │   │   │   ├── page.tsx          # 池列表
│   │   │   │   ├── add/page.tsx
│   │   │   │   └── remove/page.tsx
│   │   │   ├── stake/page.tsx
│   │   │   └── portfolio/page.tsx    # 我的流动性 / 仓位
│   │   ├── src/
│   │   │   ├── components/
│   │   │   │   ├── layout/           # Header, Footer, AppShell
│   │   │   │   ├── wallet/           # ConnectButton wrapper
│   │   │   │   ├── guard/            # NetworkGuard
│   │   │   │   ├── token/            # TokenPicker, TokenAmountInput
│   │   │   │   ├── tx/               # TxModal, TxStatusBadge
│   │   │   │   ├── swap/             # SwapForm, SlippageSettings
│   │   │   │   ├── liquidity/        # AddForm, RemoveForm, PositionCard
│   │   │   │   └── stake/            # PoolCard, StakePanel, ClaimButton
│   │   │   ├── hooks/
│   │   │   │   ├── useSwapQuote.ts
│   │   │   │   ├── useTokenAllowance.ts
│   │   │   │   ├── useApproveToken.ts
│   │   │   │   ├── useSwap.ts
│   │   │   │   ├── useAddLiquidity.ts
│   │   │   │   ├── useRemoveLiquidity.ts
│   │   │   │   ├── useStakingPools.ts
│   │   │   │   ├── useStake.ts
│   │   │   │   ├── useHarvest.ts
│   │   │   │   ├── useGasEstimate.ts
│   │   │   │   ├── useTxMachine.ts
│   │   │   │   └── useOptimisticBalance.ts
│   │   │   ├── stores/
│   │   │   │   ├── swapStore.ts
│   │   │   │   ├── liquidityStore.ts
│   │   │   │   ├── stakeStore.ts
│   │   │   │   └── settingsStore.ts  # slippage, deadline, approveMode
│   │   │   ├── config/
│   │   │   │   ├── wagmi.ts
│   │   │   │   ├── chains.ts
│   │   │   │   ├── contracts/
│   │   │   │   └── abis/
│   │   │   │       ├── router02.ts
│   │   │   │       ├── erc20.ts
│   │   │   │       ├── pair.ts
│   │   │   │       └── staking.ts
│   │   │   ├── lib/
│   │   │   │   ├── bigint.ts         # safeParseAmount, applySlippage
│   │   │   │   ├── errors.ts         # mapWalletError
│   │   │   │   ├── explorers.ts
│   │   │   │   ├── api-client.ts
│   │   │   │   └── graphql-client.ts
│   │   │   └── types/
│   │   ├── next.config.mjs
│   │   └── package.json
│   └── api/                          # Off-chain Backend
│       ├── src/
│       │   ├── index.ts
│       │   ├── routes/
│       │   ├── services/
│       │   ├── cache/
│       │   └── config/
│       └── package.json
├── subgraphs/
│   └── defi/
│       ├── schema.graphql
│       ├── subgraph.yaml
│       ├── src/mappings/
│       └── package.json
├── packages/
│   └── shared/                       # 共享类型：Token, ChainId, ApiErrorCode
├── pnpm-workspace.yaml
└── package.json
```

### 3.3 路由与页面职责

| 路由 | 渲染 | 职责 |
|------|------|------|
| `/` | SSR | 平台介绍、总 TVL（Subgraph）、快捷入口 CTA |
| `/swap` | CSR 为主 | 兑换表单、滑点、Approve/Swap、Gas 展示 |
| `/liquidity` | CSR | 池列表（TVL、储备）、跳转添加 |
| `/liquidity/add` | CSR | 双币输入、比例提示、Add Liquidity |
| `/liquidity/remove` | CSR | LP 比例滑杆、Remove Liquidity |
| `/stake` | CSR | 矿池列表（APR/APY、TVL、奖励币）、Stake/Withdraw/Claim |
| `/portfolio` | CSR | 我的 LP 仓位 + 我的质押仓位聚合看板 |

导航：Header 固定展示 Connect / 网络切换 / 原生币余额。

### 3.4 Wagmi 配置与钱包持久化

```ts
// apps/web/src/config/wagmi.ts（规格）
import { http, fallback, createConfig } from 'wagmi'
import { mainnet, bsc, polygon } from 'wagmi/chains'
import { connectorsForWallets } from '@rainbow-me/rainbowkit'
import { metaMaskWallet, walletConnectWallet, okxWallet } from '@rainbow-me/rainbowkit/wallets'

const connectors = connectorsForWallets(
  [{ groupName: 'Recommended', wallets: [metaMaskWallet, okxWallet, walletConnectWallet] }],
  { appName: 'DeFi Platform', projectId: process.env.NEXT_PUBLIC_WC_PROJECT_ID! }
)

export const wagmiConfig = createConfig({
  chains: [mainnet, bsc, polygon],
  connectors,
  ssr: true,
  transports: {
    [mainnet.id]: fallback([
      http(process.env.NEXT_PUBLIC_RPC_ETH_PRIMARY!),
      http(process.env.NEXT_PUBLIC_RPC_ETH_FALLBACK!),
      http('https://ethereum.publicnode.com'),
    ]),
    [bsc.id]: fallback([
      http(process.env.NEXT_PUBLIC_RPC_BSC_PRIMARY!),
      http(process.env.NEXT_PUBLIC_RPC_BSC_FALLBACK!),
      http('https://bsc-dataseed.binance.org'),
    ]),
    [polygon.id]: fallback([
      http(process.env.NEXT_PUBLIC_RPC_POLYGON_PRIMARY!),
      http(process.env.NEXT_PUBLIC_RPC_POLYGON_FALLBACK!),
      http('https://polygon-bor.publicnode.com'),
    ]),
  },
})
```

- RainbowKit + wagmi `ssr: true` 保证刷新后自动重连。
- 应用「目标链」存于 URL query `?chain=1|56|137` 或 `settingsStore.targetChainId`；与钱包 `chainId` 不一致时由 `NetworkGuard` 处理。

### 3.5 交易状态机（Transaction State Machine）

统一由 `useTxMachine` 管理，所有写操作（Approve / Swap / AddLP / RemoveLP / Stake / Withdraw / Harvest）复用：

| 状态 | 含义 | UI |
|------|------|-----|
| `idle` | 可发起 | 主按钮可用 |
| `signPending` | 已唤起钱包，等待签名 | 按钮 Loading「请在钱包中确认」 |
| `broadcasted` | 已获 `txHash` | TxModal：Submitted + 浏览器链接 |
| `mining` | 等待收据 | 进度中 |
| `success` | receipt.status === success | Toast 成功；invalidate queries；乐观状态固化 |
| `reverted` | receipt 失败或 simulate 失败 | Toast 失败；回滚乐观 UI |
| `rejected` | 用户拒签（code 4001） | Toast「您已取消交易签名」 |

状态迁移：

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> signPending: userClick
  signPending --> broadcasted: txHash
  signPending --> rejected: userReject_4001
  signPending --> idle: otherError
  broadcasted --> mining: waitReceipt
  mining --> success: receiptOk
  mining --> reverted: receiptFail
  success --> idle: dismiss
  reverted --> idle: dismiss
  rejected --> idle: dismiss
```

### 3.6 Zustand Stores

#### `settingsStore`

```ts
type ApproveMode = 'exact' | 'infinite'
type SettingsState = {
  slippageBps: number          // 默认 50 = 0.5%；快捷 10 / 50 / 100
  customSlippageBps: number | null
  deadlineMinutes: number      // 默认 20
  approveMode: ApproveMode     // exact | infinite(MaxUint256)
  targetChainId: 1 | 56 | 137
  setSlippageBps: (bps: number) => void
  setDeadlineMinutes: (m: number) => void
  setApproveMode: (m: ApproveMode) => void
  setTargetChainId: (id: 1 | 56 | 137) => void
}
```

#### `swapStore`

```ts
type SwapState = {
  tokenIn: Token | null
  tokenOut: Token | null
  amountIn: string             // 人类可读字符串，计算前 parseUnits
  independentField: 'exactIn'  // v1 仅支持 exactIn
  setTokenIn: (t: Token) => void
  setTokenOut: (t: Token) => void
  switchTokens: () => void
  setAmountIn: (v: string) => void
}
```

`liquidityStore` / `stakeStore` 同理：保存选中池、输入金额、remove 百分比（1–100）。

### 3.7 核心 Hooks 规格

| Hook | 输入 | 输出 | 说明 |
|------|------|------|------|
| `useSwapQuote` | tokenIn/Out, amountIn, chainId | `amountOut: bigint`, `path`, `isFetching`, `error` | `readContract` Router.`getAmountsOut`；输入防抖 300ms |
| `useTokenAllowance` | token, owner, spender | `allowance: bigint` | ERC20.`allowance` |
| `useApproveToken` | token, amount, mode | `approve()`, txMachine | exact 用 `amount`；infinite 用 `maxUint256` |
| `useGasEstimate` | prepared tx request | `gas: bigint`, `feeNative`, `canSubmit`, `blockReason` | `estimateGas` 失败 → `canSubmit=false`，文案「交易可能失败，请调高滑点或检查流动性」 |
| `useSwap` | quote + slippage + deadline | `swap()`, txMachine | 组装 `amountOutMin`、`deadline`，先 estimate 再 write |
| `useAddLiquidity` | amounts, slippage | `add()`, txMachine | 双币 allowance 检查；`addLiquidity` / `addLiquidityETH` |
| `useRemoveLiquidity` | lpAmount, slippage | `remove()`, txMachine | 需 LP approve Router |
| `useStakingPools` | chainId, account | `pools[]` | `useReadContracts` Multicall：tvl、apr、userStaked、pending |
| `useStake` / `useHarvest` | poolId, amount | write + txMachine | 成功后乐观清零 pending / 扣减 staked |
| `useOptimisticBalance` | address, token | balance overlay | Success 固化；Revert 回滚 |
| `useTxMachine` | — | state, helpers | 统一状态机 |

### 3.8 组件分层

| 层级 | 组件 | 职责 |
|------|------|------|
| 布局 | `AppShell`, `Header`, `Footer` | 导航、连接钱包、余额 |
| 守卫 | `NetworkGuard` | 钱包链 ∉ {1,56,137} 或 ≠ targetChainId → 全屏遮罩 + `switchChain` |
| Token | `TokenPicker`, `TokenAmountInput` | 列表/地址搜索；输入校验（仅数字与小数点，防溢出） |
| 交易反馈 | `TxModal`, `TxStatusBadge` | Submitted / Mining / Success；Explorer 链接 |
| 业务 | `SwapForm`, `SlippageSettings`, `AddLiquidityForm`, `RemoveLiquidityForm`, `PoolCard`, `StakePanel` | 绑定对应 store + hooks |

`NetworkGuard` 规则：

1. 未连接钱包：不遮罩，核心按钮文案为「连接钱包」。
2. 已连接且 `walletChainId` 不在支持列表：遮罩「请切换回受支持的网络（以太坊/BSC/Polygon）」。
3. 已连接且支持但 ≠ `targetChainId`：遮罩「网络不匹配」+ 一键切换到目标链。

### 3.9 BigInt 工具约定

```ts
// apps/web/src/lib/bigint.ts
// parseUserAmount(input: string, decimals: number): bigint | null
//   - 拒绝空、多余小数点、非数字、小数位 > decimals
// applySlippageMin(amountOut: bigint, slippageBps: number): bigint
 //   - amountOutMin = amountOut * (10000 - slippageBps) / 10000
// applySlippageMax(amountIn: bigint, slippageBps: number): bigint
// formatTokenAmount(amount: bigint, decimals: number, precision = 6): string
```

禁止：`Number(amount)`、`parseFloat` 参与链上金额计算。

### 3.10 错误映射

```ts
// apps/web/src/lib/errors.ts
// mapWalletError(err) =>
//   code 4001 | ACTION_REJECTED => "您已取消交易签名"
//   estimateGas / simulate 失败 => "交易可能失败，请调高滑点或检查流动性"
//   其他 => 截断短中文提示，不展示冗长英文堆栈
```

---

## 4. 智能合约接口边界

### 4.1 合约角色

| 合约 | 角色 |
|------|------|
| `UniswapV2Router02` | Swap、加/撤流动性入口 |
| `UniswapV2Factory` / `Pair` | 池创建与储备；LP Token 为 Pair ERC20 |
| `ERC20` | 余额、授权 |
| `Staking` | 质押、提现、领取奖励 |
| `Multicall3` | 批量只读（各链标准地址） |

### 4.2 Router 关键接口

```solidity
function getAmountsOut(uint amountIn, address[] calldata path)
  external view returns (uint[] memory amounts);

function swapExactTokensForTokens(
  uint amountIn,
  uint amountOutMin,
  address[] calldata path,
  address to,
  uint deadline
) external returns (uint[] memory amounts);

function swapExactETHForTokens(
  uint amountOutMin,
  address[] calldata path,
  address to,
  uint deadline
) external payable returns (uint[] memory amounts);

function swapExactTokensForETH(
  uint amountIn,
  uint amountOutMin,
  address[] calldata path,
  address to,
  uint deadline
) external returns (uint[] memory amounts);

function addLiquidity(
  address tokenA,
  address tokenB,
  uint amountADesired,
  uint amountBDesired,
  uint amountAMin,
  uint amountBMin,
  address to,
  uint deadline
) external returns (uint amountA, uint amountB, uint liquidity);

function addLiquidityETH(
  address token,
  uint amountTokenDesired,
  uint amountTokenMin,
  uint amountETHMin,
  address to,
  uint deadline
) external payable returns (uint amountToken, uint amountETH, uint liquidity);

function removeLiquidity(
  address tokenA,
  address tokenB,
  uint liquidity,
  uint amountAMin,
  uint amountBMin,
  address to,
  uint deadline
) external returns (uint amountA, uint amountB);

function removeLiquidityETH(
  address token,
  uint liquidity,
  uint amountTokenMin,
  uint amountETHMin,
  address to,
  uint deadline
) external returns (uint amountToken, uint amountETH);
```

前端参数约定：

- `path`：v1 仅直连两跳 `[tokenIn, tokenOut]`；若无 Pair 则报价失败并提示无流动性。
- `deadline`：`Math.floor(Date.now()/1000) + deadlineMinutes * 60`（number → 合约 uint）。
- `amountOutMin` / `amountAMin`：由 `applySlippage*` 用 bigint 算出。

### 4.3 ERC20 关键接口

```solidity
function balanceOf(address account) external view returns (uint256);
function allowance(address owner, address spender) external view returns (uint256);
function approve(address spender, uint256 amount) external returns (bool);
function decimals() external view returns (uint8);
function symbol() external view returns (string);
function totalSupply() external view returns (uint256);
```

原生币：余额用 `getBalance`；Swap/LP 走 `*ETH` 方法；展示层用链上 `weth` 包装地址对齐 Token 元数据。

### 4.4 Pair 关键只读

```solidity
function getReserves() external view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast);
function token0() external view returns (address);
function token1() external view returns (address);
function totalSupply() external view returns (uint256);
```

### 4.5 Staking 接口约定

```solidity
struct PoolInfo {
  address stakeToken;
  address rewardToken;
  uint256 allocPoint;
  uint256 totalStaked;
  uint256 rewardPerSecond;
  uint256 lastRewardTime;
  uint256 accRewardPerShare;
}

function poolLength() external view returns (uint256);
function poolInfo(uint256 pid) external view returns (PoolInfo memory);
function userInfo(uint256 pid, address user) external view returns (uint256 amount, uint256 rewardDebt);
function pendingReward(uint256 pid, address user) external view returns (uint256);

function stake(uint256 pid, uint256 amount) external;
function withdraw(uint256 pid, uint256 amount) external;
function harvest(uint256 pid) external;
```

APR 计算（前端或 API 均可，本设计在前端 Multicall 后本地算）：

```
yearlyRewardUsd = rewardPerSecond * 365d * rewardPriceUsd
tvlUsd = totalStaked * stakeTokenPriceUsd / 10^decimals
apr = yearlyRewardUsd / tvlUsd   // tvlUsd=0 则显示 —
apy = (1 + apr/n)^n - 1         // n=365 日复利展示用
```

价格来自 Off-chain `GET /v1/prices`。

### 4.6 事件表（Subgraph 索引）

| 来源 | Event | 索引字段 |
|------|-------|----------|
| Pair | `Swap(address indexed sender, uint amount0In, uint amount1In, uint amount0Out, uint amount1Out, address indexed to)` | 成交量、K 线 |
| Pair | `Mint(address indexed sender, uint amount0, uint amount1)` | 加池 |
| Pair | `Burn(address indexed sender, uint amount0, uint amount1, address indexed to)` | 撤池 |
| Pair | `Transfer(address indexed from, address indexed to, uint value)` | LP 仓位归属 |
| Staking | `Staked(address indexed user, uint256 indexed pid, uint256 amount)` | 质押仓位 |
| Staking | `Withdrawn(address indexed user, uint256 indexed pid, uint256 amount)` | 提现 |
| Staking | `RewardPaid(address indexed user, uint256 indexed pid, uint256 reward)` | 收益领取 |

### 4.7 ABI 管理规范

- 路径：`apps/web/src/config/abis/*.ts`
- 导出：`export const router02Abi = [...] as const`
- 禁止运行时动态拼接 ABI；所有 `writeContract` / `readContract` 使用 const ABI 以获得类型推断。

---

## 5. Off-chain Backend 设计

### 5.1 技术栈

| 项 | 选型 |
|----|------|
| 运行时 | Node.js 20 LTS |
| 框架 | Fastify 4 |
| 语言 | TypeScript strict |
| 缓存 | Redis 7 |
| 校验 | Zod |
| 日志 | pino |
| HTTP 客户端 | undici |

### 5.2 目录结构

```
apps/api/
  src/
    index.ts                 # 启动、CORS、限流插件
    config/env.ts            # Zod 校验环境变量
    routes/
      health.ts
      tokens.ts
      prices.ts
    services/
      tokenListService.ts
      priceService.ts
      coingeckoClient.ts
    cache/
      redis.ts
      keys.ts                # tokens:{chainId}, prices:{chainId}:{addr}
    middleware/
      rateLimit.ts
    types/
      api.ts
```

### 5.3 通用响应与错误码

成功：

```json
{
  "ok": true,
  "data": {}
}
```

失败：

```json
{
  "ok": false,
  "error": {
    "code": "BAD_REQUEST",
    "message": "chainId is required"
  }
}
```

| HTTP | code | 场景 |
|------|------|------|
| 400 | `BAD_REQUEST` | 缺参、chainId 非法、地址格式错误 |
| 404 | `NOT_FOUND` | 代币不在白名单且非合法地址查询无元数据 |
| 429 | `RATE_LIMITED` | 超限 |
| 502 | `UPSTREAM_ERROR` | CoinGecko 失败且无可用缓存 |
| 500 | `INTERNAL` | 未捕获异常 |

支持的 `chainId`：`1 | 56 | 137`。

### 5.4 REST 接口规格

#### `GET /v1/health`

响应：

```json
{
  "ok": true,
  "data": {
    "status": "up",
    "redis": "up",
    "version": "1.0.0",
    "ts": 1710000000
  }
}
```

#### `GET /v1/tokens?chainId=1`

| Query | 类型 | 必填 | 说明 |
|-------|------|------|------|
| chainId | number | 是 | 1 / 56 / 137 |

响应 `data`：

```json
{
  "chainId": 1,
  "updatedAt": 1710000000,
  "tokens": [
    {
      "address": "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      "symbol": "USDC",
      "name": "USD Coin",
      "decimals": 6,
      "logoURI": "https://...",
      "isNative": false,
      "tags": ["stablecoin", "default"]
    }
  ]
}
```

原生币条目：`address` 使用零地址 `0x000…000`，`isNative: true`，`symbol` 为 ETH/BNB/MATIC。

缓存：Redis key `tokens:{chainId}`，TTL **1 小时**；启动时从 `apps/api/src/data/tokenlists/{chainId}.json` 载入白名单。

#### `GET /v1/tokens/search?chainId=1&q=usdc`

| Query | 类型 | 必填 |
|-------|------|------|
| chainId | number | 是 |
| q | string | 是，长度 1–64 |

匹配规则：

1. 若 `q` 为合法 `0x` 地址：优先精确匹配白名单；未命中则尝试链上 `symbol/decimals/name`（只读 RPC，结果 **不** 自动写入白名单，响应带 `unverified: true`）。
2. 否则对 symbol/name 做大小写不敏感前缀/包含匹配，最多返回 20 条。

响应：

```json
{
  "chainId": 1,
  "query": "usdc",
  "tokens": [ /* Token 同 /v1/tokens */ ]
}
```

#### `GET /v1/prices?chainId=1&addresses=0xA0b8…,0xC02a…`

| Query | 类型 | 必填 |
|-------|------|------|
| chainId | number | 是 |
| addresses | string | 是，逗号分隔，最多 50 个 checksum/小写地址 |

响应：

```json
{
  "chainId": 1,
  "currency": "usd",
  "prices": {
    "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": {
      "usd": 1.0,
      "updatedAt": 1710000000
    }
  },
  "missing": []
}
```

地址在响应 key 中统一 **小写**。

缓存：每地址 key `price:{chainId}:{address}`，TTL **60 秒**；批量 miss 时一次请求 CoinGecko `simple/token_price`；全失败且无缓存 → `502 UPSTREAM_ERROR`。

原生币价格：用包装币 WETH/WBNB/WMATIC 地址查询，前端展示时映射到 native。

### 5.5 Token List 维护策略

1. 仓库内维护经审核 JSON 白名单（默认展示列表）。
2. 运营更新：改 JSON → 重新部署 API，或调用内部脚本 `POST /internal/tokens/reload`（仅内网 token，不对外文档化也可实现为启动加载）。
3. 用户粘贴未知地址：允许交易，但 UI 标注「未验证代币」风险提示。

### 5.6 限流与 CORS

- CORS：仅允许 `FRONTEND_ORIGIN`（如 `https://app.example.com`、本地 `http://localhost:3000`）。
- 限流：按 IP，`100 req/min`；`/v1/prices` 单独 `30 req/min`。
- 安全头：`helmet` 等价配置。

### 5.7 共享类型（packages/shared）

```ts
export type ChainId = 1 | 56 | 137

export type TokenDto = {
  address: string
  symbol: string
  name: string
  decimals: number
  logoURI: string
  isNative: boolean
  tags: string[]
  unverified?: boolean
}

export type ApiSuccess<T> = { ok: true; data: T }
export type ApiFailure = { ok: false; error: { code: string; message: string } }
```

---

## 6. The Graph Subgraph 设计

### 6.1 目录

```
subgraphs/defi/
  schema.graphql
  subgraph.yaml          # 每条链一份 network 或多实例部署
  src/mappings/
    pair.ts
    factory.ts
    staking.ts
  abis/                  # 与前端 ABI 对齐的 JSON
  package.json
```

部署策略：**每链一个 Subgraph 实例**（`defi-eth` / `defi-bsc` / `defi-polygon`），前端按 `chainId` 选择 `NEXT_PUBLIC_SUBGRAPH_URL_{CHAIN}`。

### 6.2 GraphQL Schema（实体）

```graphql
type Factory @entity {
  id: ID!                    # factory address
  pairCount: BigInt!
  totalVolumeUSD: BigDecimal!
  totalLiquidityUSD: BigDecimal!
}

type Token @entity {
  id: ID!                    # address
  symbol: String!
  name: String!
  decimals: BigInt!
  tradeVolumeUSD: BigDecimal!
}

type Pool @entity {
  id: ID!                    # pair address
  token0: Token!
  token1: Token!
  reserve0: BigDecimal!
  reserve1: BigDecimal!
  totalSupply: BigDecimal!
  reserveUSD: BigDecimal!
  volumeUSD: BigDecimal!
  txCount: BigInt!
  createdAtTimestamp: BigInt!
}

type Swap @entity {
  id: ID!                    # txHash-logIndex
  pool: Pool!
  sender: Bytes!
  to: Bytes!
  amount0In: BigDecimal!
  amount1In: BigDecimal!
  amount0Out: BigDecimal!
  amount1Out: BigDecimal!
  amountUSD: BigDecimal!
  timestamp: BigInt!
  transaction: Transaction!
}

type Transaction @entity {
  id: ID!                    # txHash
  blockNumber: BigInt!
  timestamp: BigInt!
  swaps: [Swap!]! @derivedFrom(field: "transaction")
}

type LiquidityPosition @entity {
  id: ID!                    # pairAddr-userAddr
  pool: Pool!
  user: Bytes!
  liquidityTokenBalance: BigDecimal!
}

type StakePool @entity {
  id: ID!                    # stakingAddr-pid
  pid: BigInt!
  stakeToken: Bytes!
  rewardToken: Bytes!
  totalStaked: BigDecimal!
}

type StakePosition @entity {
  id: ID!                    # stakePoolId-user
  pool: StakePool!
  user: Bytes!
  amount: BigDecimal!
  harvestedReward: BigDecimal!
}

type PoolHourData @entity {
  id: ID!                    # pairId-hourIndex
  pool: Pool!
  hourStartUnix: Int!
  volumeUSD: BigDecimal!
  reserveUSD: BigDecimal!
  open: BigDecimal!
  high: BigDecimal!
  low: BigDecimal!
  close: BigDecimal!
}

type PlatformDayData @entity {
  id: ID!                    # date (yyyy-mm-dd) or dayIndex
  date: Int!
  dailyVolumeUSD: BigDecimal!
  totalLiquidityUSD: BigDecimal!
  txCount: BigInt!
}
```

### 6.3 前端常用 Query

**最近成交**

```graphql
query RecentSwaps($first: Int!) {
  swaps(first: $first, orderBy: timestamp, orderDirection: desc) {
    id
    timestamp
    amountUSD
    amount0In
    amount1In
    amount0Out
    amount1Out
    pool { id token0 { symbol } token1 { symbol } }
    transaction { id }
  }
}
```

**池 TVL / 列表**

```graphql
query Pools($first: Int!) {
  pools(first: $first, orderBy: reserveUSD, orderDirection: desc) {
    id
    reserveUSD
    volumeUSD
    token0 { id symbol decimals }
    token1 { id symbol decimals }
    reserve0
    reserve1
    totalSupply
  }
}
```

**K 线（小时）**

```graphql
query PoolCandles($pool: ID!, $from: Int!) {
  poolHourDatas(
    where: { pool: $pool, hourStartUnix_gte: $from }
    orderBy: hourStartUnix
    orderDirection: asc
  ) {
    hourStartUnix
    open
    high
    low
    close
    volumeUSD
  }
}
```

**我的流动性**

```graphql
query MyPositions($user: Bytes!) {
  liquidityPositions(where: { user: $user, liquidityTokenBalance_gt: "0" }) {
    id
    liquidityTokenBalance
    pool {
      id
      reserveUSD
      totalSupply
      token0 { symbol id decimals }
      token1 { symbol id decimals }
      reserve0
      reserve1
    }
  }
}
```

### 6.4 React Query Key 约定

```ts
['subgraph', chainId, 'recentSwaps']
['subgraph', chainId, 'pools']
['subgraph', chainId, 'poolHourData', poolId, from]
['subgraph', chainId, 'myLp', address]
['subgraph', chainId, 'myStake', address]
['api', chainId, 'tokens']
['api', chainId, 'prices', sortedAddressesKey]
['chain', chainId, 'allowance', token, owner, spender]
['chain', chainId, 'balance', token, owner]
['chain', chainId, 'quote', tokenIn, tokenOut, amountIn]
```

交易 `success` 后：`queryClient.invalidateQueries({ queryKey: ['chain', chainId] })` 与相关 `['subgraph', chainId]`。

---

## 7. 核心业务流程

### 7.1 Swap 技术链路

```mermaid
sequenceDiagram
  participant U as User
  participant FE as Frontend
  participant API as OffchainAPI
  participant RPC as RPC
  participant W as Wallet

  U->>FE: 选择代币并输入 amountIn
  FE->>API: GET /v1/tokens/search (可选)
  FE->>RPC: getAmountsOut(amountIn, path)
  RPC-->>FE: amounts
  FE->>FE: amountOutMin = applySlippage
  FE->>RPC: allowance(owner, router)
  alt allowance < amountIn
    U->>W: Approve
    W-->>FE: txHash / receipt
  end
  FE->>RPC: estimateGas(swapExact...)
  alt estimate 失败
    FE-->>U: 拦截提示，禁止提交
  else estimate 成功
    U->>W: 确认 Swap
    W-->>FE: txHash
    FE->>FE: 乐观更新余额
    FE->>RPC: waitForTransactionReceipt
    FE->>FE: Success Toast + invalidate
  end
```

步骤规格：

1. **Quote**：`amountIn` 经 `parseUserAmount` → `bigint`；`getAmountsOut`；展示 `formatTokenAmount(amountOut)`；USD ≈ amount * price（API）。
2. **Slippage**：`amountOutMin = amountOut * (10000 - slippageBps) / 10000n`。
3. **Approve**：`allowance < amountIn` 时主按钮为 Approve；`exact` 授权 `amountIn`，`infinite` 授权 `maxUint256`。
4. **Gas**：展示 `gas * gasPrice` 折合原生币；失败则 `canSubmit=false`。
5. **Swap**：按是否原生币选择 `swapExactTokensForTokens` / `*ETH*`；`to = userAddress`；`deadline` 按设置。
6. **提交后**：TxModal 展示 `explorerTxUrl + txHash`；乐观扣减 tokenIn、增加 tokenOut；Revert 回滚；Success 刷新余额与 Recent Swaps。

### 7.2 添加 / 移除流动性

**添加**

1. 选 tokenA/tokenB；输入一侧金额时，按 `reserveB/reserveA` 估算另一侧（无池则自由比例，创建价由首笔决定）。
2. 检查双币（或单币+ETH）Allowance。
3. `amountAMin/amountBMin` 应用滑点。
4. `estimateGas` → `addLiquidity` / `addLiquidityETH`。
5. Success 后刷新 portfolio Subgraph + LP balance Multicall。

**移除**

1. 读取用户 LP `balanceOf` 与池 `totalSupply`/`getReserves`，展示可赎回底层资产预估。
2. 用户选择百分比 → `liquidity = balance * pct / 100`。
3. Approve LP → Router（如需要）。
4. `removeLiquidity` / `removeLiquidityETH` + 滑点最小值。
5. 乐观减少 LP；Success 后 invalidate。

**我的流动性看板（`/portfolio`）**

| 字段 | 来源 |
|------|------|
| 池名称、储备 | Subgraph `liquidityPositions` |
| LP 余额、占比 | `liquidityTokenBalance / totalSupply` |
| 预估底层资产 | `balance * reserve / totalSupply` |
| 预估 USD | 底层资产 * API prices |
| 手续费收益 | v1 不单独拆分未实现手续费；展示「价值含累积手续费」说明 |

### 7.3 Stake / Withdraw / Claim

1. **矿池列表**：`poolLength` + 对每个 pid Multicall `poolInfo`、`totalStaked`、`pendingReward`、`userInfo`；价格 API 算 TVL/APR。
2. **Stake**：检查 stakeToken allowance → `stake(pid, amount)`；乐观增加 `userStaked`、减少钱包余额。
3. **Withdraw**：`withdraw(pid, amount)` 支持部分/全额；乐观反向更新。
4. **Harvest**：点击后乐观将 `pendingReward → 0`，展示「领取中…」；Success 刷新；Revert 恢复原 pending。

---

## 8. 异常与边界处理矩阵

| 场景 | 检测 | 用户提示 | 系统行为 |
|------|------|----------|----------|
| 用户拒签 | error code `4001` / `ACTION_REJECTED` | 您已取消交易签名 | txMachine → `rejected`，无广播 |
| Gas 预估失败 / 将 revert | `estimateGas` / `simulateContract` throw | 交易可能失败，请调高滑点或检查流动性 | 禁止唤起钱包写交易 |
| 滑点过低导致失败 | 同上或 receipt revert | 同上 / 交易失败 | 回滚乐观 UI |
| RPC 延迟状态不同步 | Success 后 balance 短暂旧值 | 无打扰感 | 乐观更新 + 轮询/invalidate 直至一致 |
| 钱包切到非支持链 | `useChainId` ∉ {1,56,137} | 请切换回受支持的网络（以太坊/BSC/Polygon） | `NetworkGuard` 全屏遮罩 |
| 支持链但不匹配目标链 | wallet ≠ target | 网络不匹配 | 遮罩 + `switchChain(target)` |
| 无流动性 / 无 Pair | `getAmountsOut` 失败 | 暂无流动性，请更换代币对 | Quote error，禁用 Swap |
| 输入非法金额 | `parseUserAmount` null | 请输入有效金额 | 禁用提交 |
| 余额不足 | `amountIn > balance` | 余额不足 | 禁用提交 |
| Token 未授权 | `allowance < amount` | 按钮变为 Approve | 先走授权流 |
| API / Subgraph 宕机 | fetch error | 价格/历史暂不可用 | 核心 Swap 仍可用（纯 RPC）；历史区 Empty+重试 |
| WalletConnect 断连 | connector disconnect | 请重新连接钱包 | 清 account 相关 query |

---

## 9. 安全、精度与非功能需求

### 9.1 安全

- 金额：仅 `bigint`；展示层字符串化。
- 用户输入：白名单字符 `[0-9.]`，单一小数点，小数位 ≤ token.decimals。
- Approve：默认提供精确授权；无限授权需设置页二次确认文案。
- 未知代币：`unverified` 警告（钓鱼代币风险）。
- 不在前端存储私钥；不请求用户助记词。
- CSP：生产环境限制 `connect-src` 为 RPC、API、Subgraph、WalletConnect。

### 9.2 性能

- 首页 SSR：TVL 与平台简介服务端拉取 Subgraph（失败降级静态文案）。
- 矿池 Multicall：N 池合并为 1 次 RPC。
- Quote 防抖 300ms；TanStack Query 去重。
- 路由级 code splitting；钱包相关仅 client component。

### 9.3 响应式与钱包内置浏览器

- 断点：移动优先；Swap 表单单列；TokenPicker 全屏 Drawer（Radix Dialog）。
- 检测 `window.ethereum` 注入环境；深链接 WalletConnect 作为无注入时的回退。
- 避免依赖 hover 才能完成的关键操作。

### 9.4 SEO

- `/` 使用 SSR + metadata（title/description）。
- 交易页 `robots: noindex` 可按需配置（默认 index 营销页即可）。

---

## 10. 环境变量与配置

### 10.1 前端 `apps/web/.env`

```bash
NEXT_PUBLIC_WC_PROJECT_ID=
NEXT_PUBLIC_API_BASE_URL=http://localhost:4000

NEXT_PUBLIC_RPC_ETH_PRIMARY=
NEXT_PUBLIC_RPC_ETH_FALLBACK=
NEXT_PUBLIC_RPC_BSC_PRIMARY=
NEXT_PUBLIC_RPC_BSC_FALLBACK=
NEXT_PUBLIC_RPC_POLYGON_PRIMARY=
NEXT_PUBLIC_RPC_POLYGON_FALLBACK=

NEXT_PUBLIC_SUBGRAPH_URL_1=
NEXT_PUBLIC_SUBGRAPH_URL_56=
NEXT_PUBLIC_SUBGRAPH_URL_137=

NEXT_PUBLIC_DEFAULT_CHAIN_ID=1
```

合约地址不放 env，放 `config/contracts/{chainId}.ts` 便于审查与类型约束。

### 10.2 后端 `apps/api/.env`

```bash
PORT=4000
HOST=0.0.0.0
FRONTEND_ORIGIN=http://localhost:3000
REDIS_URL=redis://127.0.0.1:6379
COINGECKO_API_BASE=https://api.coingecko.com/api/v3
COINGECKO_API_KEY=
RPC_URL_1=
RPC_URL_56=
RPC_URL_137=
RATE_LIMIT_MAX=100
PRICE_RATE_LIMIT_MAX=30
LOG_LEVEL=info
```

### 10.3 Subgraph

`subgraph.yaml` 中 `network`、`address`、`startBlock` 按链填写；部署后把 Query URL 写入前端 `NEXT_PUBLIC_SUBGRAPH_URL_*`。

---

## 11. 部署拓扑

```mermaid
flowchart TB
  Users[Users] --> CDN[Vercel_Web]
  CDN --> API[API_Container]
  CDN --> RPC[Alchemy_Infura_PublicRPC]
  CDN --> Graph[TheGraph_Studio]
  API --> Redis[(Redis)]
  API --> CG[CoinGecko]
  API --> RPC
  Graph --> Chain[ETH_BSC_Polygon]
  RPC --> Chain
```

| 组件 | 部署 | 说明 |
|------|------|------|
| `apps/web` | Vercel | Preview / Production；环境变量按环境注入 |
| `apps/api` | Docker 容器（1+ 副本）+ 反向代理 HTTPS | 健康检查 `/v1/health` |
| Redis | 托管 Redis（或同 VPC 单节点开发） | 持久化 AOF 可选 |
| Subgraph | The Graph Studio / 去中心化网络 | 每链独立 deployment |
| RPC | Alchemy / Infura 主 + Public fallback | 与 wagmi `fallback` 一致 |

发布顺序建议：

1. 确认各链合约地址与 `startBlock`
2. 部署 / 同步 Subgraph
3. 部署 API + Redis，验证 `/v1/tokens`、`/v1/prices`
4. 部署 Web，配置全部 `NEXT_PUBLIC_*`
5. 烟雾测试：连接钱包 → Approve → Swap

---

## 12. 测试与 PRD 验收清单

### 12.1 测试分层

| 层级 | 内容 |
|------|------|
| 单元 | `parseUserAmount`、`applySlippage*`、`mapWalletError`、APR 计算 |
| 组件 | TokenAmountInput 校验、Slippage 快捷选项、NetworkGuard 分支 |
| 集成 | Mock wagmi：Approve→Swap 状态机；API contract 测试（Zod） |
| E2E（测试网） | 真实钱包连 Sepolia/BSC Testnet（若部署测试合约）冒烟 |
| Subgraph | matchstick 单元测试关键 mapping |

### 12.2 PRD 验收对照

| PRD 项 | 验收标准 |
|--------|----------|
| MetaMask / WalletConnect / OKX | 三者均可连接，刷新后保持连接 |
| 多链切换 | 前端切换触发钱包 `switchChain` / `addChain` |
| 代币列表与地址搜索 | 白名单搜索可用；粘贴地址可选中（未验证有警告） |
| 滑点 0.1% / 0.5% / 1% + 自定义 | 写入 `amountOutMin` 正确（抽样计算用例） |
| Approve 精确/无限 | 设置项切换后授权额度符合预期 |
| Gas 预估展示 | Swap 前显示原生币 Gas 费用 |
| 添加/移除流动性 | LP 余额与底层资产变化正确 |
| 我的流动性看板 | 展示池、LP、占比、USD 估值 |
| 矿池列表 APR/TVL/奖励币 | Multicall 数据与价格展示完整 |
| Stake / 部分与全额 Withdraw | 仓位变化正确 |
| Claim / Harvest | pending 清零，奖励到账 |
| 拒签文案 | 取消签名中文提示，无英文堆栈 |
| 预估失败拦截 | 不弹出钱包；中文风险提示 |
| 乐观更新 | Claim 后 UI 立即反馈，失败回滚 |
| 非支持网络遮罩 | 切到不支持链时全局遮罩 |
| SSR 首页 | `/` 首屏服务端 HTML 含关键营销/TVL 区域 |
| BigInt | 代码审查：业务金额路径无 `number` 运算 |
| 响应式 | PC + H5 主流程可完成；内置 DApp 浏览器可唤起 |

### 12.3 里程碑建议

| 里程碑 | 交付 |
|--------|------|
| M1 | Monorepo 脚手架、Wagmi/RainbowKit、NetworkGuard、TokenPicker |
| M2 | Swap 全流程（Quote/Approve/Swap/TxModal） |
| M3 | Liquidity Add/Remove + Portfolio LP |
| M4 | Staking 列表与 Stake/Withdraw/Harvest |
| M5 | Off-chain API + 价格展示 |
| M6 | Subgraph 历史成交/K线/TVL + 首页 SSR |
| M7 | 异常矩阵打磨、多链地址配置、生产部署 |

---

## 附录 A. 滑点计算示例

- `amountOut = 1000000n`（假设 6 decimals 即 1.0）
- `slippageBps = 50`（0.5%）
- `amountOutMin = 1000000n * 9950n / 10000n = 995000n`

## 附录 B. 与草案 tdd.md 的关系

本文件为完整实现规格，吸收 [tdd.md](tdd.md) 中的架构、状态机、Multicall、乐观更新与 BigInt 方案，并补齐：前端目录与路由、Off-chain API 字段、Subgraph Schema、合约事件、环境变量、部署拓扑与 PRD 验收清单。日常开发以本文件为准；`tdd.md` 可作为早期草案存档保留。
