const hre = require("hardhat");

async function main() {
  const VehicleHistory = await hre.ethers.getContractFactory("VehicleHistory");
  const vehicleHistory = await VehicleHistory.deploy();
  await vehicleHistory.waitForDeployment();

  const address = await vehicleHistory.getAddress();
  console.log("VehicleHistory deployed to:", address);
  console.log("Copy this address into backend/.env as CONTRACT_ADDRESS");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
