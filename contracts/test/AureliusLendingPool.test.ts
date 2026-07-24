import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";

const WAD = ethers.parseEther("1");
const YEAR = 365 * 24 * 60 * 60;

describe("AureliusLendingPool", function () {
  async function deployFixture() {
    const [owner, supplier, borrower, liquidator, treasury] = await ethers.getSigners();

    const Token = await ethers.getContractFactory("MockERC20");
    const weth = await Token.deploy("Wrapped Ether", "WETH", 18);
    const usdc = await Token.deploy("USD Coin", "USDC", 6);

    const Oracle = await ethers.getContractFactory("AureliusOracle");
    const oracle = await Oracle.deploy(owner.address);
    await oracle.setPrice(await weth.getAddress(), 3_000n * 10n ** 8n);
    await oracle.setPrice(await usdc.getAddress(), 1n * 10n ** 8n);

    const Pool = await ethers.getContractFactory("AureliusLendingPool");
    const pool = await Pool.deploy(await oracle.getAddress(), treasury.address, owner.address);

    const config = {
      loanToValueBps: 8_000,
      liquidationThresholdBps: 8_500,
      liquidationBonusBps: 500,
      reserveFactorBps: 1_000,
      baseRatePerYear: ethers.parseEther("0.02"),
      slopePerYear: ethers.parseEther("0.12"),
      active: true,
    };
    await pool.addReserve(await weth.getAddress(), config);
    await pool.addReserve(await usdc.getAddress(), config);

    await weth.mint(borrower.address, ethers.parseEther("10"));
    await usdc.mint(supplier.address, 100_000n * 10n ** 6n);
    await usdc.mint(liquidator.address, 100_000n * 10n ** 6n);
    await weth.connect(borrower).approve(await pool.getAddress(), ethers.MaxUint256);
    await usdc.connect(supplier).approve(await pool.getAddress(), ethers.MaxUint256);
    await usdc.connect(borrower).approve(await pool.getAddress(), ethers.MaxUint256);
    await usdc.connect(liquidator).approve(await pool.getAddress(), ethers.MaxUint256);

    return { owner, supplier, borrower, liquidator, treasury, weth, usdc, oracle, pool };
  }

  it("rejects fee-on-transfer repayments so debt requires exact assets", async function () {
    const { owner, supplier, borrower, weth, pool, oracle } = await deployFixture();
    const Token = await ethers.getContractFactory("MockFeeOnTransferERC20");
    const feeToken = await Token.deploy("Fee Token", "FEE", 6);
    const config = {
      loanToValueBps: 8_000,
      liquidationThresholdBps: 8_500,
      liquidationBonusBps: 500,
      reserveFactorBps: 1_000,
      baseRatePerYear: ethers.parseEther("0.02"),
      slopePerYear: ethers.parseEther("0.12"),
      active: true,
    };
    await oracle.setPrice(await feeToken.getAddress(), 10n ** 8n);
    await pool.connect(owner).addReserve(await feeToken.getAddress(), config);
    await feeToken.mint(supplier.address, 50_000n * 10n ** 6n);
    await feeToken.connect(supplier).approve(await pool.getAddress(), ethers.MaxUint256);
    await feeToken.connect(borrower).approve(await pool.getAddress(), ethers.MaxUint256);
    await pool.connect(supplier).supply(await feeToken.getAddress(), 50_000n * 10n ** 6n);
    await pool.connect(borrower).supply(await weth.getAddress(), ethers.parseEther("5"));
    await pool.connect(borrower).setUseAsCollateral(await weth.getAddress(), true);
    await pool.connect(borrower).borrow(await feeToken.getAddress(), 5_000n * 10n ** 6n);
    await feeToken.connect(borrower).setFeeBps(100);

    await expect(pool.connect(borrower).repay(await feeToken.getAddress(), 1_000n * 10n ** 6n))
      .to.be.revertedWithCustomError(pool, "TransferMismatch");
  });

  it("ignores stale prices for reserves an account does not use", async function () {
    const { owner, borrower, weth, usdc, pool, oracle } = await deployFixture();
    const Token = await ethers.getContractFactory("MockERC20");
    const unused = await Token.deploy("Unused", "UNU", 18);
    const config = {
      loanToValueBps: 8_000,
      liquidationThresholdBps: 8_500,
      liquidationBonusBps: 500,
      reserveFactorBps: 1_000,
      baseRatePerYear: ethers.parseEther("0.02"),
      slopePerYear: ethers.parseEther("0.12"),
      active: true,
    };
    await oracle.setPrice(await unused.getAddress(), 10n ** 8n);
    await pool.connect(owner).addReserve(await unused.getAddress(), config);
    await pool.connect(borrower).supply(await weth.getAddress(), ethers.parseEther("1"));
    await pool.connect(borrower).setUseAsCollateral(await weth.getAddress(), true);

    await time.increase(60 * 60 + 1);
    await oracle.setPrice(await weth.getAddress(), 3_000n * 10n ** 8n);
    await oracle.setPrice(await usdc.getAddress(), 1n * 10n ** 8n);

    expect((await pool.getAccountData(borrower.address)).collateralUsd).to.equal(3_000n * 10n ** 8n);
  });

  it("supplies assets and mints one-to-one shares initially", async function () {
    const { supplier, usdc, pool } = await deployFixture();
    const amount = 25_000n * 10n ** 6n;

    await expect(pool.connect(supplier).supply(await usdc.getAddress(), amount))
      .to.emit(pool, "Supplied")
      .withArgs(await usdc.getAddress(), supplier.address, amount, amount);
    expect(await pool.supplyBalanceOf(supplier.address, await usdc.getAddress())).to.equal(amount);
  });

  it("allows borrowing only against enabled collateral", async function () {
    const { supplier, borrower, weth, usdc, pool } = await deployFixture();
    await pool.connect(supplier).supply(await usdc.getAddress(), 50_000n * 10n ** 6n);
    await pool.connect(borrower).supply(await weth.getAddress(), ethers.parseEther("5"));

    await expect(pool.connect(borrower).borrow(await usdc.getAddress(), 5_000n * 10n ** 6n))
      .to.be.revertedWithCustomError(pool, "HealthFactorTooLow");

    await pool.connect(borrower).setUseAsCollateral(await weth.getAddress(), true);
    await pool.connect(borrower).borrow(await usdc.getAddress(), 5_000n * 10n ** 6n);
    const account = await pool.getAccountData(borrower.address);
    expect(account.collateralUsd).to.equal(15_000n * 10n ** 8n);
    expect(account.debtUsd).to.equal(5_000n * 10n ** 8n);
    expect(account.healthFactor).to.be.gt(WAD);
  });

  it("enforces the configured LTV instead of the liquidation threshold", async function () {
    const { supplier, borrower, weth, usdc, pool } = await deployFixture();
    await pool.connect(supplier).supply(await usdc.getAddress(), 50_000n * 10n ** 6n);
    await pool.connect(borrower).supply(await weth.getAddress(), ethers.parseEther("5"));
    await pool.connect(borrower).setUseAsCollateral(await weth.getAddress(), true);

    await expect(pool.connect(borrower).borrow(await usdc.getAddress(), 12_001n * 10n ** 6n))
      .to.be.revertedWithCustomError(pool, "BorrowCapacityExceeded");

    await pool.connect(borrower).borrow(await usdc.getAddress(), 12_000n * 10n ** 6n);
    const account = await pool.getAccountData(borrower.address);
    expect(account.borrowCapacityUsd).to.equal(12_000n * 10n ** 8n);
    expect(account.availableBorrowsUsd).to.equal(0);
  });

  it("accrues borrower interest and supplier yield through indexes", async function () {
    const { supplier, borrower, weth, usdc, pool, oracle } = await deployFixture();
    await pool.connect(supplier).supply(await usdc.getAddress(), 50_000n * 10n ** 6n);
    await pool.connect(borrower).supply(await weth.getAddress(), ethers.parseEther("5"));
    await pool.connect(borrower).setUseAsCollateral(await weth.getAddress(), true);
    await pool.connect(borrower).borrow(await usdc.getAddress(), 10_000n * 10n ** 6n);

    const debtBefore = await pool.borrowBalanceOf(borrower.address, await usdc.getAddress());
    const supplyBefore = await pool.supplyBalanceOf(supplier.address, await usdc.getAddress());
    await time.increase(YEAR / 2);
    await oracle.setPrice(await weth.getAddress(), 3_000n * 10n ** 8n);
    await oracle.setPrice(await usdc.getAddress(), 1n * 10n ** 8n);

    expect(await pool.borrowBalanceOf(borrower.address, await usdc.getAddress())).to.be.gt(debtBefore);
    expect(await pool.supplyBalanceOf(supplier.address, await usdc.getAddress())).to.be.gt(supplyBefore);
  });

  it("blocks collateral withdrawals that would make an account unhealthy", async function () {
    const { supplier, borrower, weth, usdc, pool } = await deployFixture();
    await pool.connect(supplier).supply(await usdc.getAddress(), 50_000n * 10n ** 6n);
    await pool.connect(borrower).supply(await weth.getAddress(), ethers.parseEther("5"));
    await pool.connect(borrower).setUseAsCollateral(await weth.getAddress(), true);
    await pool.connect(borrower).borrow(await usdc.getAddress(), 10_000n * 10n ** 6n);

    await expect(pool.connect(borrower).withdraw(await weth.getAddress(), ethers.parseEther("2")))
      .to.be.revertedWithCustomError(pool, "HealthFactorTooLow");
  });

  it("liquidates half of an unhealthy debt and pays a collateral bonus", async function () {
    const { supplier, borrower, liquidator, weth, usdc, pool, oracle } = await deployFixture();
    await pool.connect(supplier).supply(await usdc.getAddress(), 50_000n * 10n ** 6n);
    await pool.connect(borrower).supply(await weth.getAddress(), ethers.parseEther("5"));
    await pool.connect(borrower).setUseAsCollateral(await weth.getAddress(), true);
    await pool.connect(borrower).borrow(await usdc.getAddress(), 10_000n * 10n ** 6n);

    await oracle.setPrice(await weth.getAddress(), 2_000n * 10n ** 8n);
    const debtBefore = await pool.borrowBalanceOf(borrower.address, await usdc.getAddress());
    const liquidatorWethBefore = await weth.balanceOf(liquidator.address);
    await pool.connect(liquidator).liquidate(
      borrower.address,
      await usdc.getAddress(),
      await weth.getAddress(),
      ethers.MaxUint256,
    );

    // A few wei of interest accrue between the pre-liquidation read and mined transaction.
    expect(await pool.borrowBalanceOf(borrower.address, await usdc.getAddress())).to.be.closeTo(debtBefore / 2n, 20n);
    expect(await weth.balanceOf(liquidator.address)).to.be.gt(liquidatorWethBefore);
  });

  it("never seizes a supplied asset that was not enabled as collateral", async function () {
    const { supplier, borrower, liquidator, weth, usdc, pool, oracle } = await deployFixture();
    await pool.connect(supplier).supply(await usdc.getAddress(), 50_000n * 10n ** 6n);
    await pool.connect(borrower).supply(await weth.getAddress(), ethers.parseEther("5"));
    await usdc.mint(borrower.address, 1_000n * 10n ** 6n);
    await pool.connect(borrower).supply(await usdc.getAddress(), 1_000n * 10n ** 6n);
    await pool.connect(borrower).setUseAsCollateral(await weth.getAddress(), true);
    await pool.connect(borrower).borrow(await usdc.getAddress(), 10_000n * 10n ** 6n);
    await oracle.setPrice(await weth.getAddress(), 2_000n * 10n ** 8n);

    await expect(
      pool.connect(liquidator).liquidate(
        borrower.address,
        await usdc.getAddress(),
        await usdc.getAddress(),
        ethers.MaxUint256,
      ),
    ).to.be.revertedWithCustomError(pool, "CollateralNotEnabled");
  });

  it("rejects stale oracle prices", async function () {
    const { supplier, usdc, pool } = await deployFixture();
    await pool.connect(supplier).supply(await usdc.getAddress(), 1_000n * 10n ** 6n);
    await pool.connect(supplier).setUseAsCollateral(await usdc.getAddress(), true);
    await time.increase(60 * 60 + 1);
    await expect(pool.getAccountData(supplier.address)).to.be.revertedWithCustomError(pool, "StalePrice");
  });

  it("allows the owner to pause risk-increasing operations", async function () {
    const { owner, supplier, usdc, pool } = await deployFixture();
    await pool.connect(owner).setPaused(true);
    await expect(pool.connect(supplier).supply(await usdc.getAddress(), 100n))
      .to.be.revertedWithCustomError(pool, "EnforcedPause");
  });
});
