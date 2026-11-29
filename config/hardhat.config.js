/**
 * @author Nguyễn Văn Khôi
 * @file config/hardhat.config.js
 * @description Cau hinh Hardhat cuc bo (chainId 31337) va tuy chon testnet Sepolia qua bien moi truong .env.
 */

const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });
require("@nomicfoundation/hardhat-toolbox");

const ROOT_DIR = path.resolve(__dirname, "..");

const networks = {
  hardhat: {
    chainId: 31337,
  },
  localhost: {
    url: "http://127.0.0.1:8545",
    chainId: 31337,
  },
};

if (process.env.SEPOLIA_RPC_URL && process.env.DEPLOYER_PRIVATE_KEY) {
  networks.sepolia = {
    url: process.env.SEPOLIA_RPC_URL,
    accounts: [process.env.DEPLOYER_PRIVATE_KEY],
    chainId: 11155111,
  };
}

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
    },
  },
  paths: {
    root: ROOT_DIR,
    sources: path.resolve(ROOT_DIR, "src", "contracts"),
    tests: path.resolve(ROOT_DIR, "tests"),
    cache: path.resolve(ROOT_DIR, "cache"),
    artifacts: path.resolve(ROOT_DIR, "artifacts"),
  },
  networks,
};
