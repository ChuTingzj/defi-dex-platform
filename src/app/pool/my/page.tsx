import { LiquidityPositionCard } from '@/components/pool/LiquidityPositionCard';

export default function MyLiquidityPage() {
  return (
    <div className="max-w-md mx-auto space-y-4">
      <h1 className="text-xl font-semibold mb-4">我的流动性</h1>
      <LiquidityPositionCard />
    </div>
  );
}
