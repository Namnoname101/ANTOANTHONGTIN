/**
 * @author Trương Công Quảng Đại
 * @file src/scripts/deploy.js
 * @description Trien khai hop dong DiplomaRegistry, uy quyen vi Phong Dao tao khi chay local,
 *              va xuat dia chi + ABI sang src/web/config/deployment.json cho giao dien web.
 */

const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const signers = await hre.ethers.getSigners();
  const deployer = signers[0];

  const Factory = await hre.ethers.getContractFactory("DiplomaRegistry");
  const registry = await Factory.deploy();
  await registry.waitForDeployment();

  const contractAddress = await registry.getAddress();
  const networkInfo = await hre.ethers.provider.getNetwork();
  const initialIssuers = [deployer.address];

  const isLocalNetwork = hre.network.name === "hardhat" || hre.network.name === "localhost";
  if (isLocalNetwork && signers.length > 1) {
    const facultyIssuer = signers[1];
    const tx = await registry.connect(deployer).addIssuer(facultyIssuer.address);
    await tx.wait();
    initialIssuers.push(facultyIssuer.address);
  }

  const artifact = await hre.artifacts.readArtifact("DiplomaRegistry");
  const outputDir = path.resolve(__dirname, "..", "web", "config");
  const outputPath = path.join(outputDir, "deployment.json");
  fs.mkdirSync(outputDir, { recursive: true });

  const deploymentPayload = {
    contractName: "DiplomaRegistry",
    contractAddress,
    chainId: Number(networkInfo.chainId),
    networkName: hre.network.name,
    deployedAt: new Date().toISOString(),
    ownerAddress: deployer.address,
    initialIssuers,
    abi: artifact.abi,
  };

  fs.writeFileSync(outputPath, JSON.stringify(deploymentPayload, null, 2) + "\n", "utf8");

  console.log(`DiplomaRegistry deployed to: ${contractAddress}`);
  console.log(`Network: ${hre.network.name} (chainId ${deploymentPayload.chainId})`);
  console.log(`Owner: ${deployer.address}`);
  console.log(`Initial authorized issuers: ${initialIssuers.join(", ")}`);
  console.log(`Saved web config: ${outputPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
