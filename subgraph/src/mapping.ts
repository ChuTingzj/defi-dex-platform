import {
  PoolAdded as PoolAddedEvent,
  Deposit as DepositEvent,
  Withdraw as WithdrawEvent,
  Harvest as HarvestEvent,
} from "../generated/MasterChef/MasterChef";
import { Pool, User, UserStake, HarvestEvent as HarvestEntity, DepositEvent as DepositEntity, WithdrawEvent as WithdrawEntity } from "../generated/schema";
import { BigInt } from "@graphprotocol/graph-ts";

export function handlePoolAdded(event: PoolAddedEvent): void {
  let pool = new Pool(event.params.pid.toString());
  pool.pid = event.params.pid.toI32();
  pool.allocPoint = event.params.allocPoint;
  pool.totalStaked = BigInt.fromI32(0);
  pool.lastRewardBlock = event.block.number;
  pool.accRewardPerShare = BigInt.fromI32(0);
  pool.createdAt = event.block.timestamp;
  pool.createdTxHash = event.transaction.hash;
  pool.stakingToken = event.params.stakingToken.toHexString();
  pool.save();
}

function getOrCreateUser(address: string): User {
  let user = User.load(address);
  if (user == null) {
    user = new User(address);
    user.save();
  }
  return user as User;
}

function getOrCreateUserStake(poolId: string, userId: string): UserStake {
  let id = poolId + "-" + userId;
  let stake = UserStake.load(id);
  if (stake == null) {
    stake = new UserStake(id);
    stake.pool = poolId;
    stake.user = userId;
    stake.amount = BigInt.fromI32(0);
    stake.rewardDebt = BigInt.fromI32(0);
  }
  return stake as UserStake;
}

export function handleDeposit(event: DepositEvent): void {
  let poolId = event.params.pid.toString();
  let userId = event.params.user.toHexString();
  getOrCreateUser(userId);

  let stake = getOrCreateUserStake(poolId, userId);
  stake.amount = stake.amount.plus(event.params.amount);
  stake.lastUpdatedAt = event.block.timestamp;
  stake.save();

  let pool = Pool.load(poolId);
  if (pool != null) {
    pool.totalStaked = pool.totalStaked.plus(event.params.amount);
    pool.save();
  }

  let deposit = new DepositEntity(event.transaction.hash.toHexString() + "-" + event.logIndex.toString());
  deposit.pool = poolId;
  deposit.user = userId;
  deposit.amount = event.params.amount;
  deposit.timestamp = event.block.timestamp;
  deposit.txHash = event.transaction.hash;
  deposit.save();
}

export function handleWithdraw(event: WithdrawEvent): void {
  let poolId = event.params.pid.toString();
  let userId = event.params.user.toHexString();

  let stake = getOrCreateUserStake(poolId, userId);
  stake.amount = stake.amount.minus(event.params.amount);
  stake.lastUpdatedAt = event.block.timestamp;
  stake.save();

  let pool = Pool.load(poolId);
  if (pool != null) {
    pool.totalStaked = pool.totalStaked.minus(event.params.amount);
    pool.save();
  }

  let withdraw = new WithdrawEntity(event.transaction.hash.toHexString() + "-" + event.logIndex.toString());
  withdraw.pool = poolId;
  withdraw.user = userId;
  withdraw.amount = event.params.amount;
  withdraw.timestamp = event.block.timestamp;
  withdraw.txHash = event.transaction.hash;
  withdraw.save();
}

export function handleHarvest(event: HarvestEvent): void {
  let poolId = event.params.pid.toString();
  let userId = event.params.user.toHexString();
  getOrCreateUser(userId);

  let harvest = new HarvestEntity(event.transaction.hash.toHexString() + "-" + event.logIndex.toString());
  harvest.pool = poolId;
  harvest.user = userId;
  harvest.amount = event.params.amount;
  harvest.timestamp = event.block.timestamp;
  harvest.txHash = event.transaction.hash;
  harvest.blockNumber = event.block.number;
  harvest.save();
}
