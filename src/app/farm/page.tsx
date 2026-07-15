import { PoolList } from '@/components/farm/PoolList';

export default function FarmPage() {
  return (
    <div className="max-w-2xl mx-auto">
      <h1 className="text-xl font-semibold mb-6">质押挖矿</h1>
      <PoolList />
    </div>
  );
}
