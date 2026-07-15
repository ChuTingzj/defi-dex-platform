const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("MasterChef", function () {
  let masterChef, stakingToken, rewardToken;
  let owner, user1;

  beforeEach(async function () {
    [owner, user1] = await ethers.getSigners();

    const MockERC20 = await ethers.getContractFactory("MockERC20");
    stakingToken = await MockERC20.deploy("Stake Token", "STK", 18);
    rewardToken = await MockERC20.deploy("Reward Token", "RWD", 18);

    const MasterChef = await ethers.getContractFactory("MasterChef");
    masterChef = await MasterChef.deploy(await rewardToken.getAddress(), ethers.parseEther("1"));

    await masterChef.addPool(await stakingToken.getAddress(), 100);
    await rewardToken.transfer(await masterChef.getAddress(), ethers.parseEther("100000"));
    await stakingToken.transfer(user1.address, ethers.parseEther("1000"));
  });

  it("should allow deposit", async function () {
    await stakingToken.connect(user1).approve(await masterChef.getAddress(), ethers.parseEther("100"));
    await masterChef.connect(user1).deposit(0, ethers.parseEther("100"));

    const userInfo = await masterChef.userInfo(0, user1.address);
    expect(userInfo.amount).to.equal(ethers.parseEther("100"));
  });

  it("should allow withdraw", async function () {
    await stakingToken.connect(user1).approve(await masterChef.getAddress(), ethers.parseEther("100"));
    await masterChef.connect(user1).deposit(0, ethers.parseEther("100"));
    await masterChef.connect(user1).withdraw(0, ethers.parseEther("50"));

    const userInfo = await masterChef.userInfo(0, user1.address);
    expect(userInfo.amount).to.equal(ethers.parseEther("50"));
  });

  it("should accumulate and harvest rewards", async function () {
    await stakingToken.connect(user1).approve(await masterChef.getAddress(), ethers.parseEther("100"));
    await masterChef.connect(user1).deposit(0, ethers.parseEther("100"));

    await ethers.provider.send("evm_mine", []);
    await ethers.provider.send("evm_mine", []);

    const pending = await masterChef.pendingReward(0, user1.address);
    expect(pending).to.be.gt(0);

    await masterChef.connect(user1).harvest(0);
    const balance = await rewardToken.balanceOf(user1.address);
    expect(balance).to.be.gt(0);
  });

  it("should emergency withdraw without rewards", async function () {
    await stakingToken.connect(user1).approve(await masterChef.getAddress(), ethers.parseEther("100"));
    await masterChef.connect(user1).deposit(0, ethers.parseEther("100"));

    const rewardBefore = await rewardToken.balanceOf(user1.address);
    await masterChef.connect(user1).emergencyWithdraw(0);
    const rewardAfter = await rewardToken.balanceOf(user1.address);

    expect(rewardAfter).to.equal(rewardBefore);
    const stakeBalance = await stakingToken.balanceOf(user1.address);
    expect(stakeBalance).to.equal(ethers.parseEther("1000"));
  });

  it("should restrict addPool to owner", async function () {
    await expect(
      masterChef.connect(user1).addPool(await stakingToken.getAddress(), 50)
    ).to.be.reverted;
  });
});
