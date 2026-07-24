import { ethers } from "hardhat";

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log(`Deploying Aurelius from ${deployer.address}`);

  const Oracle = await ethers.getContractFactory("AureliusOracle");
  const oracle = await Oracle.deploy(deployer.address);
  await oracle.waitForDeployment();

  const Pool = await ethers.getContractFactory("AureliusLendingPool");
  const pool = await Pool.deploy(await oracle.getAddress(), deployer.address, deployer.address);
  await pool.waitForDeployment();

  console.table({
    oracle: await oracle.getAddress(),
    lendingPool: await pool.getAddress(),
  });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
