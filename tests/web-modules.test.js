/**
 * @author Nguyễn Văn Linh
 * @file tests/web-modules.test.js
 * @description Kiem thu cac module JS phia trinh duyet: hasher.js (SHA-256), validation.js (kiem tra PDF/hash/dia chi) va contract.js (giai ma loi).
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { pathToFileURL } = require("url");
const { expect } = require("chai");
const { ethers } = require("hardhat");

const ROOT_DIR = path.resolve(__dirname, "..");
const PDF_DIR = path.join(ROOT_DIR, "data", "pdfs");

function toArrayBuffer(nodeBuffer) {
  return nodeBuffer.buffer.slice(nodeBuffer.byteOffset, nodeBuffer.byteOffset + nodeBuffer.byteLength);
}

describe("Web Client Modules (hasher.js, validation.js, contract.js)", function () {
  let hasherMod;
  let validationMod;
  let contractMod;

  before(async function () {
    hasherMod = await import(pathToFileURL(path.join(ROOT_DIR, "src/web/js/hasher.js")).href);
    validationMod = await import(pathToFileURL(path.join(ROOT_DIR, "src/web/js/validation.js")).href);
    contractMod = await import(pathToFileURL(path.join(ROOT_DIR, "src/web/js/contract.js")).href);
  });

  describe("hasher.js (Client-side SHA-256)", function () {
    it("should compute exact SHA-256 matching Node crypto for van_bang_goc.pdf", async function () {
      const buf = fs.readFileSync(path.join(PDF_DIR, "van_bang_goc.pdf"));
      const expected = "0x" + crypto.createHash("sha256").update(buf).digest("hex");
      const actual = await hasherMod.sha256HexFromBuffer(toArrayBuffer(buf));
      expect(actual).to.equal(expected);
    });

    it("should detect %PDF- magic header and reject plain text buffers", function () {
      const pdfBuf = fs.readFileSync(path.join(PDF_DIR, "van_bang_goc.pdf"));
      const txtBuf = Buffer.from("Day khong phai la tep PDF that", "utf8");
      expect(hasherMod.hasPdfHeader(toArrayBuffer(pdfBuf))).to.equal(true);
      expect(hasherMod.hasPdfHeader(toArrayBuffer(txtBuf))).to.equal(false);
    });

    it("should report 0 hex diffs for identical hashes and >40 hex diffs for 1-byte tampered PDF", async function () {
      const bufOrig = fs.readFileSync(path.join(PDF_DIR, "van_bang_goc.pdf"));
      const bufTampered = fs.readFileSync(path.join(PDF_DIR, "van_bang_sua_1_byte.pdf"));
      const h1 = await hasherMod.sha256HexFromBuffer(toArrayBuffer(bufOrig));
      const h2 = await hasherMod.sha256HexFromBuffer(toArrayBuffer(bufTampered));

      const same = hasherMod.computeHashDiff(h1, h1);
      expect(same.identical).to.equal(true);
      expect(same.diffHexChars).to.equal(0);
      expect(same.totalHexChars).to.equal(64);

      const diff = hasherMod.computeHashDiff(h1, h2);
      expect(diff.identical).to.equal(false);
      expect(diff.diffHexChars).to.be.greaterThan(40);
      expect(diff.totalHexChars).to.equal(64);
    });
  });

  describe("validation.js (Web Input Validation)", function () {
    it("should reject missing file, 0-byte file, oversized (>20MB) file, non-.pdf extension, and fake .pdf without %PDF-", function () {
      const validPdfBuf = toArrayBuffer(fs.readFileSync(path.join(PDF_DIR, "van_bang_goc.pdf")));
      const fakePdfBuf = toArrayBuffer(Buffer.from("plain text renamed to pdf", "utf8"));

      expect(validationMod.validatePdfFile(null, null).ok).to.equal(false);
      expect(validationMod.validatePdfFile({ name: "empty.pdf", size: 0 }, new ArrayBuffer(0)).ok).to.equal(false);
      expect(
        validationMod.validatePdfFile({ name: "huge.pdf", size: validationMod.MAX_PDF_BYTES + 1 }, validPdfBuf).ok
      ).to.equal(false);
      expect(validationMod.validatePdfFile({ name: "notes.txt", size: 100 }, validPdfBuf).ok).to.equal(false);
      expect(validationMod.validatePdfFile({ name: "fake.pdf", size: 25 }, fakePdfBuf).ok).to.equal(false);

      const okRes = validationMod.validatePdfFile({ name: "van_bang_goc.pdf", size: validPdfBuf.byteLength }, validPdfBuf);
      expect(okRes.ok).to.equal(true);
    });

    it("should normalize uppercase/whitespace SHA-256 hash and reject ZeroHash or malformed hashes", function () {
      const upper = "  0x14F3E9A2783C51CFAD30EBBDC7EA07B73C547887CE10E3BA9667D42F27CF2182  ";
      const valid = validationMod.validateDocHash(upper);
      expect(valid.ok).to.equal(true);
      expect(valid.normalized).to.equal(upper.trim().toLowerCase());

      expect(validationMod.validateDocHash("0x" + "0".repeat(64)).ok).to.equal(false);
      expect(validationMod.validateDocHash("0x1234").ok).to.equal(false);
      expect(validationMod.validateDocHash("0x" + "z".repeat(64)).ok).to.equal(false);
    });

    it("should validate Ethereum addresses and reject ZeroAddress or invalid strings", function () {
      const validAddr = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
      const okRes = validationMod.validateAddress(`  ${validAddr}  `, ethers.isAddress);
      expect(okRes.ok).to.equal(true);
      expect(okRes.normalized).to.equal(validAddr);

      expect(validationMod.validateAddress(ethers.ZeroAddress, ethers.isAddress).ok).to.equal(false);
      expect(validationMod.validateAddress("not-an-address", ethers.isAddress).ok).to.equal(false);
    });

    it("should fail fast on oversized/invalid PDF metadata before reading arrayBuffer and read valid PDF only once", async function () {
      const validPdfBuf = toArrayBuffer(fs.readFileSync(path.join(PDF_DIR, "van_bang_goc.pdf")));
      let oversizedReads = 0;
      const hugeFile = {
        name: "huge.pdf",
        size: validationMod.MAX_PDF_BYTES + 1024,
        async arrayBuffer() {
          oversizedReads++;
          return validPdfBuf;
        },
      };
      const hugeRes = await validationMod.validateAndHashPdfFile(hugeFile);
      expect(hugeRes.ok).to.equal(false);
      expect(oversizedReads).to.equal(0);

      let validReads = 0;
      const goodFile = {
        name: "van_bang_goc.pdf",
        size: validPdfBuf.byteLength,
        async arrayBuffer() {
          validReads++;
          return validPdfBuf;
        },
      };
      const okRes = await validationMod.validateAndHashPdfFile(goodFile);
      expect(okRes.ok).to.equal(true);
      expect(validReads).to.equal(1);
      expect(okRes.hash).to.match(/^0x[0-9a-f]{64}$/);
    });

    it("should omit stale file name when verifying a manually pasted hash that differs from last hashed file", function () {
      const hashA = "0x" + "a".repeat(64);
      const hashB = "0x" + "b".repeat(64);
      expect(validationMod.resolveVerifiedFileName(hashA, hashA, "van_bang_goc.pdf")).to.equal("van_bang_goc.pdf");
      expect(validationMod.resolveVerifiedFileName(hashB, hashA, "van_bang_goc.pdf")).to.equal("");
    });
  });

  describe("contract.js (Error Decoding & Diagnostics)", function () {
    it("should clear active signer on disconnectWallet so switching to MetaMask never signs with stale Hardhat account", async function () {
      const deployment = JSON.parse(
        fs.readFileSync(path.join(ROOT_DIR, "src", "web", "config", "deployment.json"), "utf8")
      );
      const fakeProvider = {
        async getCode() {
          return "0x60806040";
        },
        async getSigner(addr) {
          return { async getAddress() { return addr; } };
        },
      };
      const fakeEthers = {
        Interface: ethers.Interface,
        JsonRpcProvider: function () { return fakeProvider; },
        Contract: function () {
          return {
            async owner() { return "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"; },
            async isIssuer() { return true; },
            async issue() { throw new Error("SHOULD_NOT_BE_CALLED_AFTER_DISCONNECT"); },
          };
        },
      };

      const origFetch = globalThis.fetch;
      globalThis.fetch = async (url) => ({
        ok: true,
        async json() {
          if (String(url).includes("demo-accounts")) {
            return {
              accounts: [{ address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266", label: "Owner" }],
            };
          }
          return deployment;
        },
      });

      try {
        const client = contractMod.createDiplomaClient({ ethersLib: fakeEthers });
        await client.init();
        expect(client.getState().connectedAddress).to.equal("0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266");
        expect(client.getState().isIssuer).to.equal(true);

        const afterDisconnect = client.disconnectWallet("metamask");
        expect(afterDisconnect.mode).to.equal("metamask");
        expect(afterDisconnect.connectedAddress).to.equal("");
        expect(afterDisconnect.isIssuer).to.equal(false);
        expect(afterDisconnect.isOwner).to.equal(false);

        let caughtErr = null;
        try {
          await client.issue("0x" + "1".repeat(64));
        } catch (err) {
          caughtErr = err;
        }
        expect(caughtErr).to.not.equal(null);
        expect(caughtErr.message).to.include("kết nối ví");
      } finally {
        globalThis.fetch = origFetch;
      }
    });

    it("should decode DiplomaRegistry custom errors and offline RPC errors into Vietnamese messages", function () {
      const deployment = JSON.parse(
        fs.readFileSync(path.join(ROOT_DIR, "src", "web", "config", "deployment.json"), "utf8")
      );
      const iface = new ethers.Interface(deployment.abi);

      const errUnauthorized = {
        data: iface.encodeErrorResult("UnauthorizedIssuer", ["0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"]),
      };
      const decoded1 = contractMod.decodeContractError(errUnauthorized, iface);
      expect(decoded1.code).to.equal("UnauthorizedIssuer");
      expect(decoded1.message).to.include("không có quyền");

      const errAlreadyIssued = {
        data: iface.encodeErrorResult("AlreadyIssued", ["0x" + "1".repeat(64)]),
      };
      const decoded2 = contractMod.decodeContractError(errAlreadyIssued, iface);
      expect(decoded2.code).to.equal("AlreadyIssued");

      const errOffline = new Error("Failed to fetch http://127.0.0.1:8545 (ECONNREFUSED)");
      const decoded3 = contractMod.decodeContractError(errOffline, iface);
      expect(decoded3.code).to.equal("NETWORK_OFFLINE");
      expect(decoded3.message).to.include("Hardhat");
    });

    it("should preserve NETWORK_OFFLINE error code on verify() and listWalletsWithStatus() fallback when node is offline", async function () {
      const deployment = JSON.parse(
        fs.readFileSync(path.join(ROOT_DIR, "src", "web", "config", "deployment.json"), "utf8")
      );
      let destroyed = false;
      const fakeEthers = {
        Interface: ethers.Interface,
        JsonRpcProvider: function () {
          return {
            async getCode() {
              throw new Error("Failed to fetch http://127.0.0.1:8545 (ECONNREFUSED)");
            },
            destroy() {
              destroyed = true;
            },
          };
        },
      };
      const origFetch = globalThis.fetch;
      globalThis.fetch = async (url) => ({
        ok: true,
        async json() {
          if (String(url).includes("demo-accounts")) {
            return {
              accounts: [
                { address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266", label: "Ví Nhà trường", role: "owner_issuer" },
              ],
            };
          }
          return deployment;
        },
      });

      try {
        const client = contractMod.createDiplomaClient({ ethersLib: fakeEthers });
        const state = await client.init();
        expect(state.nodeOnline).to.equal(false);
        expect(destroyed).to.equal(true);

        let verifyErr = null;
        try {
          await client.verify("0x" + "1".repeat(64));
        } catch (err) {
          verifyErr = err;
        }
        expect(verifyErr).to.not.equal(null);
        expect(verifyErr.code).to.equal("NETWORK_OFFLINE");

        const wallets = await client.listWalletsWithStatus();
        expect(wallets).to.have.lengthOf(1);
        expect(wallets[0].isIssuer).to.equal(false);
      } finally {
        globalThis.fetch = origFetch;
      }
    });

    it("should aggregate listWalletsWithStatus() from demo accounts, Hardhat accounts, and Issuer events", async function () {
      const deployment = JSON.parse(
        fs.readFileSync(path.join(ROOT_DIR, "src", "web", "config", "deployment.json"), "utf8")
      );
      const ownerAddr = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
      const facultyAddr = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
      const strangerAddr = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";
      const externalIssuer = "0x90F79bf6EB2c4f870365E785982E1f101E93b906";

      const authorizedSet = new Set([ownerAddr.toLowerCase(), facultyAddr.toLowerCase(), externalIssuer.toLowerCase()]);

      const fakeProvider = {
        async getCode() { return "0x6080"; },
        async getSigner(addr) { return { async getAddress() { return addr; } }; },
        async listAccounts() {
          return [
            { address: ownerAddr },
            { address: facultyAddr },
            { address: strangerAddr },
          ];
        },
      };
      const fakeEthers = {
        Interface: ethers.Interface,
        JsonRpcProvider: function () { return fakeProvider; },
        Contract: function () {
          return {
            async owner() { return ownerAddr; },
            async isIssuer(addr) { return authorizedSet.has(addr.toLowerCase()); },
            filters: {
              IssuerAdded: () => "IssuerAdded",
              IssuerRemoved: () => "IssuerRemoved",
            },
            async queryFilter(filterName) {
              if (filterName === "IssuerAdded") {
                return [{ args: { issuer: externalIssuer } }];
              }
              return [];
            },
          };
        },
      };

      const origFetch = globalThis.fetch;
      globalThis.fetch = async (url) => ({
        ok: true,
        async json() {
          if (String(url).includes("demo-accounts")) {
            return {
              accounts: [
                { index: 0, address: ownerAddr, label: "Ví Nhà trường", description: "Owner" },
                { index: 1, address: facultyAddr, label: "Ví Phòng Đào tạo", description: "Issuer" },
                { index: 2, address: strangerAddr, label: "Ví Kẻ lạ", description: "No role" },
              ],
            };
          }
          return deployment;
        },
      });

      try {
        const client = contractMod.createDiplomaClient({ ethersLib: fakeEthers });
        await client.init();
        const wallets = await client.listWalletsWithStatus();

        expect(wallets).to.have.lengthOf(4);
        expect(wallets[0]).to.include({ address: ownerAddr, isOwner: true, isIssuer: true, isCurrent: true, isLocalDemo: true });
        expect(wallets[1]).to.include({ address: facultyAddr, isOwner: false, isIssuer: true, isCurrent: false, isLocalDemo: true });
        expect(wallets[2]).to.include({ address: strangerAddr, isOwner: false, isIssuer: false, isCurrent: false, isLocalDemo: true });
        expect(wallets[3]).to.include({ address: externalIssuer, isOwner: false, isIssuer: true, isLocalDemo: false });
      } finally {
        globalThis.fetch = origFetch;
      }
    });

    it("should aggregate listDiplomas() from DiplomaIssued and DiplomaRevoked events newest-first", async function () {
      const deployment = JSON.parse(
        fs.readFileSync(path.join(ROOT_DIR, "src", "web", "config", "deployment.json"), "utf8")
      );
      const ownerAddr = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
      const facultyAddr = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
      const hash1 = "0x" + "1".repeat(64);
      const hash2 = "0x" + "2".repeat(64);

      const fakeProvider = {
        async getCode() { return "0x6080"; },
        async getSigner(addr) { return { async getAddress() { return addr; } }; },
      };
      const fakeEthers = {
        Interface: ethers.Interface,
        JsonRpcProvider: function () { return fakeProvider; },
        Contract: function () {
          return {
            async owner() { return ownerAddr; },
            async isIssuer() { return true; },
            filters: {
              DiplomaIssued: () => "DiplomaIssued",
              DiplomaRevoked: () => "DiplomaRevoked",
            },
            async queryFilter(filterName) {
              if (filterName === "DiplomaIssued") {
                return [
                  { blockNumber: 1, index: 0, transactionHash: "0xaaa1", args: { docHash: hash1, issuer: ownerAddr, issuedAt: 1700000100n } },
                  { blockNumber: 2, index: 0, transactionHash: "0xaaa2", args: { docHash: hash2, issuer: facultyAddr, issuedAt: 1700000200n } },
                ];
              }
              if (filterName === "DiplomaRevoked") {
                return [
                  { blockNumber: 3, index: 0, transactionHash: "0xbbb1", args: { docHash: hash1, revokedBy: ownerAddr, revokedAt: 1700000300n } },
                ];
              }
              return [];
            },
          };
        },
      };

      const origFetch = globalThis.fetch;
      globalThis.fetch = async (url) => ({
        ok: true,
        async json() {
          if (String(url).includes("demo-accounts")) return { accounts: [] };
          return deployment;
        },
      });

      try {
        const client = contractMod.createDiplomaClient({ ethersLib: fakeEthers });
        await client.init();
        const list = await client.listDiplomas();

        expect(list).to.have.lengthOf(2);
        // Newest issued (block 2) appears first
        expect(list[0]).to.include({
          docHash: hash2,
          status: "VALID",
          issuer: facultyAddr,
          issuedAt: 1700000200,
          issueTxHash: "0xaaa2",
        });
        expect(list[1]).to.include({
          docHash: hash1,
          status: "REVOKED",
          issuer: ownerAddr,
          issuedAt: 1700000100,
          revokedBy: ownerAddr,
          revokedAt: 1700000300,
          revokeTxHash: "0xbbb1",
        });
      } finally {
        globalThis.fetch = origFetch;
      }
    });
  });
});
