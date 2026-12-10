import hardhatToolboxMochaEthersPlugin from "@nomicfoundation/hardhat-toolbox-mocha-ethers";
import { configVariable, defineConfig } from "hardhat/config";

export default defineConfig({
  plugins: [hardhatToolboxMochaEthersPlugin],
  solidity: {
    profiles: {
      default: {
        version: "0.8.34",
      },
      production: {
        version: "0.8.34",
        settings: {
          optimizer: {
            enabled: true,
            runs: 200,
          },
        },
      },
    },
  },
  networks: {
    hardhatMainnet: {
      type: "edr-simulated",
      chainType: "l1",
    },
    hardhatOp: {
      type: "edr-simulated",
      chainType: "op",
    },
    sepolia: {
      type: "http",
      chainType: "l1",
      url: configVariable("SEPOLIA_RPC_URL"),
      accounts: [configVariable("SEPOLIA_PRIVATE_KEY")],
    },
  },
    test: {
    solidity: {
      profiles: {
        default: {
          fuzz: {
            runs: 256,
          },
          invariant: {
            runs: 32,
            depth: 30,
            failOnRevert: true,
          },
        },
        final: {
          fuzz: {
            runs: 1000,
          },
          invariant: {
            runs: 128,
            depth: 60,
            failOnRevert: true,
          },
        },
      },
    },
  },
});