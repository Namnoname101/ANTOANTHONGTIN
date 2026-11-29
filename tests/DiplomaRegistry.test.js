/**
 * @author Phùng Đình Tuấn Kiệt
 * @file tests/DiplomaRegistry.test.js
 * @description Bo 21 ca kiem thu tu dong cho hop dong DiplomaRegistry (chuan, bien, loi, sai quyen, sua 1 byte, quyen rieng tu).
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { expect } = require("chai");
const { ethers } = require("hardhat");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");

const PDF_DIR = path.resolve(__dirname, "..", "data", "pdfs");

const Status = {
  NOT_FOUND: 0n,
  VALID: 1n,
  REVOKED: 2n,
};

function readPdfBuffer(fileName) {
  return fs.readFileSync(path.join(PDF_DIR, fileName));
}

function sha256Bytes32(buffer) {
  return "0x" + crypto.createHash("sha256").update(buffer).digest("hex");
}

describe("DiplomaRegistry Smart Contract", function () {
  let registry;
  let owner;
  let facultyIssuer;
  let attacker;
  let otherAccount;

  let hashOriginal;
  let hashTampered1Byte;
  let hashUnissued;
  let hashRevokedSample;

  before(function () {
    hashOriginal = sha256Bytes32(readPdfBuffer("van_bang_goc.pdf"));
    hashTampered1Byte = sha256Bytes32(readPdfBuffer("van_bang_sua_1_byte.pdf"));
    hashUnissued = sha256Bytes32(readPdfBuffer("van_bang_chua_cap.pdf"));
    hashRevokedSample = sha256Bytes32(readPdfBuffer("van_bang_bi_thu_hoi.pdf"));
  });

  beforeEach(async function () {
    [owner, facultyIssuer, attacker, otherAccount] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory("DiplomaRegistry");
    registry = await Factory.deploy();
    await registry.waitForDeployment();
  });

  describe("1. Deployment & Default Permissions", function () {
    it("1. should set deployer as owner and automatically authorize owner as issuer", async function () {
      expect(await registry.owner()).to.equal(owner.address);
      expect(await registry.isIssuer(owner.address)).to.equal(true);
      expect(await registry.isIssuer(attacker.address)).to.equal(false);
    });

    it("2. should emit IssuerAdded for deployer during deployment", async function () {
      const deployTx = registry.deploymentTransaction();
      await expect(deployTx)
        .to.emit(registry, "IssuerAdded")
        .withArgs(owner.address, owner.address, anyValue);
    });
  });

  describe("2. Issuer Management (Access Control)", function () {
    it("3. should allow owner to add a new authorized issuer and emit IssuerAdded", async function () {
      await expect(registry.connect(owner).addIssuer(facultyIssuer.address))
        .to.emit(registry, "IssuerAdded")
        .withArgs(facultyIssuer.address, owner.address, anyValue);
      expect(await registry.isIssuer(facultyIssuer.address)).to.equal(true);
    });

    it("4. should allow newly authorized issuer to issue a diploma", async function () {
      await registry.connect(owner).addIssuer(facultyIssuer.address);
      await expect(registry.connect(facultyIssuer).issue(hashOriginal))
        .to.emit(registry, "DiplomaIssued")
        .withArgs(hashOriginal, facultyIssuer.address, anyValue);

      const rec = await registry.verify(hashOriginal);
      expect(rec.status).to.equal(Status.VALID);
      expect(rec.issuer).to.equal(facultyIssuer.address);
    });

    it("5. should revert with UnauthorizedOwner when non-owner calls addIssuer", async function () {
      await expect(registry.connect(attacker).addIssuer(otherAccount.address))
        .to.be.revertedWithCustomError(registry, "UnauthorizedOwner")
        .withArgs(attacker.address);
    });

    it("6. should revert with UnauthorizedOwner when non-owner calls removeIssuer", async function () {
      await registry.connect(owner).addIssuer(facultyIssuer.address);
      await expect(registry.connect(attacker).removeIssuer(facultyIssuer.address))
        .to.be.revertedWithCustomError(registry, "UnauthorizedOwner")
        .withArgs(attacker.address);
    });

    it("7. should reject ZeroAddress and duplicate issuer in addIssuer", async function () {
      await expect(registry.connect(owner).addIssuer(ethers.ZeroAddress))
        .to.be.revertedWithCustomError(registry, "InvalidAddress");

      await expect(registry.connect(owner).addIssuer(owner.address))
        .to.be.revertedWithCustomError(registry, "IssuerAlreadyAuthorized")
        .withArgs(owner.address);
    });

    it("8. should reject removing owner, non-issuer, or ZeroAddress, and block removed issuer from acting", async function () {
      await expect(registry.connect(owner).removeIssuer(ethers.ZeroAddress))
        .to.be.revertedWithCustomError(registry, "InvalidAddress");

      await expect(registry.connect(owner).removeIssuer(owner.address))
        .to.be.revertedWithCustomError(registry, "CannotRemoveOwner");

      await expect(registry.connect(owner).removeIssuer(attacker.address))
        .to.be.revertedWithCustomError(registry, "IssuerNotAuthorized")
        .withArgs(attacker.address);

      await registry.connect(owner).addIssuer(facultyIssuer.address);
      await expect(registry.connect(owner).removeIssuer(facultyIssuer.address))
        .to.emit(registry, "IssuerRemoved")
        .withArgs(facultyIssuer.address, owner.address, anyValue);

      expect(await registry.isIssuer(facultyIssuer.address)).to.equal(false);

      await expect(registry.connect(facultyIssuer).issue(hashOriginal))
        .to.be.revertedWithCustomError(registry, "UnauthorizedIssuer")
        .withArgs(facultyIssuer.address);
    });
  });

  describe("3. Issuing Diplomas", function () {
    it("9. should issue diploma with SHA-256 of van_bang_goc.pdf and record VALID metadata", async function () {
      await expect(registry.connect(owner).issue(hashOriginal))
        .to.emit(registry, "DiplomaIssued")
        .withArgs(hashOriginal, owner.address, anyValue);

      const rec = await registry.verify(hashOriginal);
      expect(rec.status).to.equal(Status.VALID);
      expect(rec.issuer).to.equal(owner.address);
      expect(rec.issuedAt).to.be.greaterThan(0n);
      expect(rec.revokedBy).to.equal(ethers.ZeroAddress);
      expect(rec.revokedAt).to.equal(0n);
    });

    it("10. should revert with AlreadyIssued when issuing the same VALID hash twice", async function () {
      await registry.connect(owner).issue(hashOriginal);
      await expect(registry.connect(owner).issue(hashOriginal))
        .to.be.revertedWithCustomError(registry, "AlreadyIssued")
        .withArgs(hashOriginal);
    });

    it("11. should revert with AlreadyIssued when attempting to re-issue a REVOKED hash", async function () {
      await registry.connect(owner).issue(hashRevokedSample);
      await registry.connect(owner).revoke(hashRevokedSample);

      await expect(registry.connect(owner).issue(hashRevokedSample))
        .to.be.revertedWithCustomError(registry, "AlreadyIssued")
        .withArgs(hashRevokedSample);
    });

    it("12. should revert with InvalidHash when issuing bytes32(0)", async function () {
      await expect(registry.connect(owner).issue(ethers.ZeroHash))
        .to.be.revertedWithCustomError(registry, "InvalidHash");
    });

    it("13. should revert with UnauthorizedIssuer when unauthorized wallet calls issue", async function () {
      await expect(registry.connect(attacker).issue(hashOriginal))
        .to.be.revertedWithCustomError(registry, "UnauthorizedIssuer")
        .withArgs(attacker.address);
    });
  });

  describe("4. Revoking Diplomas", function () {
    it("14. should revoke a VALID diploma, update revokedBy/revokedAt, preserve issuer/issuedAt, and emit DiplomaRevoked", async function () {
      await registry.connect(owner).addIssuer(facultyIssuer.address);
      await registry.connect(owner).issue(hashRevokedSample);
      const beforeRevoke = await registry.verify(hashRevokedSample);

      await expect(registry.connect(facultyIssuer).revoke(hashRevokedSample))
        .to.emit(registry, "DiplomaRevoked")
        .withArgs(hashRevokedSample, facultyIssuer.address, anyValue);

      const afterRevoke = await registry.verify(hashRevokedSample);
      expect(afterRevoke.status).to.equal(Status.REVOKED);
      expect(afterRevoke.issuer).to.equal(owner.address);
      expect(afterRevoke.issuedAt).to.equal(beforeRevoke.issuedAt);
      expect(afterRevoke.revokedBy).to.equal(facultyIssuer.address);
      expect(afterRevoke.revokedAt).to.be.greaterThanOrEqual(beforeRevoke.issuedAt);
    });

    it("15. should revert with DiplomaNotFound or InvalidHash when revoking unissued or zero hash", async function () {
      await expect(registry.connect(owner).revoke(ethers.ZeroHash))
        .to.be.revertedWithCustomError(registry, "InvalidHash");

      await expect(registry.connect(owner).revoke(hashUnissued))
        .to.be.revertedWithCustomError(registry, "DiplomaNotFound")
        .withArgs(hashUnissued);
    });

    it("16. should revert with AlreadyRevoked when revoking an already REVOKED diploma", async function () {
      await registry.connect(owner).issue(hashRevokedSample);
      await registry.connect(owner).revoke(hashRevokedSample);

      await expect(registry.connect(owner).revoke(hashRevokedSample))
        .to.be.revertedWithCustomError(registry, "AlreadyRevoked")
        .withArgs(hashRevokedSample);
    });

    it("17. should revert with UnauthorizedIssuer when unauthorized wallet calls revoke", async function () {
      await registry.connect(owner).issue(hashOriginal);
      await expect(registry.connect(attacker).revoke(hashOriginal))
        .to.be.revertedWithCustomError(registry, "UnauthorizedIssuer")
        .withArgs(attacker.address);
    });
  });

  describe("5. Verification Scenarios & On-Chain Privacy", function () {
    it("18. should distinguish all 4 real PDF sample scenarios (VALID, 1-byte tampered NOT_FOUND, unissued NOT_FOUND, REVOKED)", async function () {
      await registry.connect(owner).issue(hashOriginal);
      await registry.connect(owner).issue(hashRevokedSample);
      await registry.connect(owner).revoke(hashRevokedSample);

      expect((await registry.verify(hashOriginal)).status).to.equal(Status.VALID);
      expect((await registry.verify(hashTampered1Byte)).status).to.equal(Status.NOT_FOUND);
      expect((await registry.verify(hashUnissued)).status).to.equal(Status.NOT_FOUND);
      expect((await registry.verify(hashRevokedSample)).status).to.equal(Status.REVOKED);
    });

    it("19. should prove 1-byte PDF modification completely invalidates on-chain SHA-256 match", async function () {
      const origBuf = readPdfBuffer("van_bang_goc.pdf");
      const tamperedBuf = readPdfBuffer("van_bang_sua_1_byte.pdf");
      expect(origBuf.length).to.equal(tamperedBuf.length);

      let byteDiffs = 0;
      for (let i = 0; i < origBuf.length; i++) {
        if (origBuf[i] !== tamperedBuf[i]) byteDiffs++;
      }
      expect(byteDiffs).to.equal(1);
      expect(hashOriginal).to.not.equal(hashTampered1Byte);

      await registry.connect(owner).issue(hashOriginal);
      expect((await registry.verify(hashOriginal)).status).to.equal(Status.VALID);
      expect((await registry.verify(hashTampered1Byte)).status).to.equal(Status.NOT_FOUND);
    });

    it("20. should send only 36-byte calldata (4-byte selector + 32-byte SHA-256 hash) with zero student PII on-chain", async function () {
      const tx = await registry.connect(owner).issue(hashOriginal);
      await tx.wait();

      // 0x + 8 hex (selector) + 64 hex (bytes32 hash) = 74 characters = 36 bytes
      expect(tx.data.length).to.equal(74);
      const rawBytesAscii = Buffer.from(tx.data.slice(2), "hex").toString("ascii");
      expect(rawBytesAscii).to.not.include("NGUYEN VAN MAU");
      expect(rawBytesAscii).to.not.include("SV000001");
      expect(rawBytesAscii).to.not.include("%PDF-");
    });

    it("21. should return clean NOT_FOUND record when calling verify(bytes32(0)) without reverting", async function () {
      const rec = await registry.verify(ethers.ZeroHash);
      expect(rec.status).to.equal(Status.NOT_FOUND);
      expect(rec.issuer).to.equal(ethers.ZeroAddress);
      expect(rec.issuedAt).to.equal(0n);
      expect(rec.revokedBy).to.equal(ethers.ZeroAddress);
      expect(rec.revokedAt).to.equal(0n);
    });
  });
});
