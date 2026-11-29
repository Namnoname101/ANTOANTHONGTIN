/**
 * @author Phùng Đình Tuấn Kiệt
 * @file tests/sample-data.test.js
 * @description Kiem thu bo tep PDF mau (ban goc, sua 1 byte, chua cap, thu hoi) va file tai khoan demo.
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { expect } = require("chai");

const ROOT_DIR = path.resolve(__dirname, "..");
const PDF_DIR = path.join(ROOT_DIR, "data", "pdfs");
const DEMO_ACCOUNTS_PATH = path.join(ROOT_DIR, "data", "demo_keys", "demo-accounts.json");

function sha256Hex(buffer) {
  return "0x" + crypto.createHash("sha256").update(buffer).digest("hex");
}

describe("Sample Data & Demo Accounts", function () {
  const expectedFiles = [
    "van_bang_goc.pdf",
    "van_bang_sua_1_byte.pdf",
    "van_bang_chua_cap.pdf",
    "van_bang_bi_thu_hoi.pdf",
  ];

  it("should have all 4 synthetic PDF files starting with %PDF- magic header", function () {
    for (const fileName of expectedFiles) {
      const fullPath = path.join(PDF_DIR, fileName);
      expect(fs.existsSync(fullPath), `Missing sample PDF: ${fileName}`).to.equal(true);
      const buf = fs.readFileSync(fullPath);
      expect(buf.length).to.be.greaterThan(100);
      expect(buf.subarray(0, 5).toString("ascii")).to.equal("%PDF-");
    }
  });

  it("should ensure van_bang_sua_1_byte.pdf differs from van_bang_goc.pdf by exactly 1 byte and changes SHA-256 completely", function () {
    const orig = fs.readFileSync(path.join(PDF_DIR, "van_bang_goc.pdf"));
    const tampered = fs.readFileSync(path.join(PDF_DIR, "van_bang_sua_1_byte.pdf"));

    expect(tampered.length).to.equal(orig.length);

    let diffCount = 0;
    for (let i = 0; i < orig.length; i++) {
      if (orig[i] !== tampered[i]) diffCount++;
    }
    expect(diffCount).to.equal(1);

    const hashOrig = sha256Hex(orig);
    const hashTampered = sha256Hex(tampered);
    expect(hashTampered).to.not.equal(hashOrig);
  });

  it("should store only public demo addresses in demo-accounts.json without private keys or mnemonics", function () {
    const raw = fs.readFileSync(DEMO_ACCOUNTS_PATH, "utf8");
    expect(raw).to.not.match(/privateKey|private_key|mnemonic|seedPhrase/i);

    const data = JSON.parse(raw);
    expect(data.accounts).to.be.an("array").with.lengthOf(3);
    for (const acc of data.accounts) {
      expect(acc.address).to.match(/^0x[0-9a-fA-F]{40}$/);
    }
  });
});
