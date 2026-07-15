# 多链 DeFi 综合交易与质押平台 - 技术设计方案

## 1. 系统整体架构设计 (System Architecture)

系统采用**读写分离**的去中心化架构，前端作为唯一的交互入口，通过 RPC 节点与区块链直接进行“写”操作，通过索引服务进行高效的“读”操作。

* **前端展示层 (Frontend Layer):** 基于 Next.js，负责 UI 渲染、钱包管理、交易状态机维护。
* **链上交互层 (Web3 Middleware):** 基于 Wagmi + Viem 构建，负责 ABI 解析、Gas 估算、交易签名、事件监听。
* **链下数据服务 (Read Backend - The Graph):** 将智能合约的 Event Logs 抓取并构建为 GraphQL API，供前端快速查询历史交易、K 线、TVL 等聚合数据。
* **链上状态层 (Write Backend - Smart Contracts):** 部署在多条 EVM 链上的 Solidity 智能合约（Router、Pair、ERC20、Staking），负责资产转移、流动性计算和状态存储。
* **辅助后端 (Optional Off-chain API):** 轻量级 Node.js 服务，用于缓存 CoinGecko 的代币法币价格（USD 计价）、维护代币白名单列表（Token List）。

---

## 2. 前端技术架构 (Frontend Architecture)

前端架构设计的核心目标是：**高性能、多链状态解耦、极致的异常捕获。**

### 2.1 技术栈选型

* **框架:** Next.js (App Router) + React 18
* **语言:** TypeScript (开启严格模式，确保链上交互参数类型安全)
* **样式:** Tailwind CSS + Radix UI (无头组件库)
* **Web3 核心:**
* **Wagmi v2:** 用于处理 React 的 Web3 状态（Hooks，如 `useReadContract`, `useWriteContract`）。
* **Viem v2:** 替代 Ethers.js，作为底层的链上通信和数据格式化库（性能更高，包体积更小）。
* **RainbowKit / ConnectKit:** 封装好的多钱包及多链切换 UI 组件。

* **状态管理:**
* **Zustand:** 管理全局 UI 状态（如弹窗、滑点设置、当前选中的交易对）。
* **React Query (TanStack Query):** 管理从 The Graph 或传统 API 获取的异步服务端状态（自带缓存和重试机制）。

### 2.2 核心模块设计

#### 2.2.1 统一钱包配置模块 (Wagmi Config)

* **配置多链:** 在 `wagmi.config.ts` 中引入 `mainnet`, `bsc`, `polygon`。
* **RPC 降级策略:** 使用 `fallback` 传输协议，配置多个 RPC Providers（如 Alchemy, Infura, 官方公共节点）。当主节点限流（Rate Limit）时，自动平滑切换至备用节点。

#### 2.2.2 交易状态机模块 (Transaction State Machine)

Web3 交易生命周期漫长，必须设计严格的状态机来反馈给用户。

* `Idle`: 初始状态，等待用户点击。
* `Sign_Pending`: 已唤起钱包，等待用户点击“确认签名”。
* `Broadcasted`: 交易已提交到 Mempool，获取到 `txHash`，展示加载动画和区块浏览器链接。
* `Mining`: 监听区块打包状态，使用 `useWaitForTransactionReceipt`。
* `Success` / `Revert`: 交易确认或失败。若失败，解析 Revert Reason 并展示给用户。

---

## 3. 后端与数据层设计 (Backend & Data Layer)

### 3.1 链上智能合约 (Smart Contracts - The "True" Backend)

*前端无需编写合约，但必须清晰定义与合约联调的接口边界。*

* **Router Contract (路由合约):** 前端主要交互对象。提供 `swapExactTokensForTokens` (代币换代币), `addLiquidity` (添加流动性) 等核心方法。
* **ERC20 Token Contracts:** 交互 `balanceOf` (查余额), `allowance` (查授权额度), `approve` (授权)。
* **ABI 管理规范:** 将所有 ABI 压缩打包为 JSON，放置于前端 `src/config/abis/` 目录下。使用 Viem 的 `const assertion` (`as const`) 导出，配合 TypeScript 实现类型推断，防止前端传错参数。

### 3.2 The Graph 数据索引服务 (Read Data Layer)

为了解决 RPC 无法高效遍历历史区块的问题，搭建 The Graph 节点（Subgraph）。

* **Entity 定义:**
* `Swap`: 记录每次交易的 `sender`, `amountIn`, `amountOut`, `timestamp`。
* `Pool`: 记录流动性池的 `reserve0`, `reserve1`, `totalLiquidity`。

* **前端查询:** 前端通过 GraphQL 客户端（如 `graphql-request` + `React Query`）请求 Subgraph。例如查询用户的历史交易记录，做到页面秒开。

---

## 4. 核心业务流程实现方案 (Core Workflows)

### 4.1 Swap (兑换) 功能技术链路

1. **输入与查询 (Quote):** 用户输入数量 A。前端通过 `Multicall` (批量查询) 获取代币对的储备量，通过本地公式或只读调用 Router 合约的 `getAmountsOut` 方法，实时计算出能兑换的数量 B。
2. **滑点控制 (Slippage):** 根据用户设置的滑点（如 0.5%），前端使用 `BigInt` 计算出最低接收数量 `amountOutMin`。
3. **授权检查 (Allowance Check):**

* 调用 ERC20 合约的 `allowance(userAddress, routerAddress)`。
* 如果返回值 `< amountIn`，按钮显示“Approve”，唤起 `approve` 交易。

4. **发起交易 (Swap):**

* 调用 Router 合约的 `swapExactTokensForTokens`。
* 参数打包：`amountIn`, `amountOutMin`, `path`, `to`, `deadline` (当前时间戳 + 20分钟)。
* 调用 `viem` 的 `estimateGas`，如果估算失败（说明交易必定 Revert），前端拦截并提示“流动性不足或滑点过低”。

### 4.2 质押与收益获取 (Staking & Harvesting)

* **数据聚合加载:** 首页需要展示 10 个矿池的 APR 和用户个人质押量。如果不优化，需要发出 `10 * N` 个 RPC 请求。
* **解决方案:** 引入 Wagmi 的 `useReadContracts` (基于 `Multicall3` 协议)，将几十个独立的读合约请求打包成 **1 个 RPC 请求** 发送，极大降低网络 IO 延迟。

---

## 5. 关键技术难点与性能优化策略 (重点展示实战经验)

### 5.1 精度丢失与大数处理安全 (BigInt Handling)

* **痛点:** JavaScript 的 `Number` 无法处理超过 $2^{53}-1$ 的大数，而链上代币（如 ETH）默认是 18 位小数，稍微大一点的金额极易造成精度丢失。
* **方案:** 系统内所有涉及金额的计算，**全面封杀原生 `Number**`，统一采用 ES2020 的 `BigInt`。
* **工具函数:** 封装统一的转换 Hook，接收接口数据时使用 `viem/parseUnits` 转为 BigInt 参与计算，渲染到页面时使用 `viem/formatUnits` 转为带千分位的字符串。

### 5.2 多链数据隔离与网络错乱防护 (Network Conflict Prevention)

* **痛点:** 用户在 MetaMask 中手动把网络切到了 BSC，但当前页面是基于 Polygon 的，如果不做防护，交易会发错链或导致数据错乱。
* **方案:**
* 使用 `useChainId` 监听当前钱包网络。
* 构建全局路由守卫（Guard Component）。当检测到 `wallet_chainId !== App_Target_ChainId` 时，整个页面的核心交互区渲染为“Network Mismatch (网络不匹配)”遮罩层。
* 提供一键按钮，通过触发 `switchChain` 强制唤起钱包切换回正确网络。

### 5.3 乐观更新与数据一致性 (Optimistic UI)

* **痛点:** 用户点击“领取收益 (Claim)”，链上交易可能需要 15 秒才能确认。如果这 15 秒内 UI 毫无反应，用户体验极差。
* **方案:** 采用 **乐观更新 (Optimistic Updates)**。

1. 用户在钱包确认签名后，前端立即将界面的“待领取收益”数值归零，展示“领取中...”。
2. 当监听到 `Transaction Receipt` (交易成功) 后，静默刷新 React Query 缓存，同步最新真实链上数据。
3. 如果监听到交易 `Revert` (失败)，前端捕获错误，将“待领取收益”的数值**回滚**恢复原样，并弹出失败提示。
