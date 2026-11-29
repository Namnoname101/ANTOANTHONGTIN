/**
 * @author Phùng Đình Tuấn Kiệt
 * @file src/scripts/generate-evidence.js
 * @description Tu dong tao bo minh chung thuc nghiem vao thu muc evidence/:
 *              1) evidence/pdf-hashes.json (so sanh SHA-256 & khac biet 1 byte)
 *              2) evidence/test-results.txt (ket qua chay npx hardhat test)
 *              3) evidence/demo-scenarios.log (log 5 kich ban cap/xac thuc/sua 1 byte/sai quyen/thu hoi)
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execSync } = require("child_process");
const hre = require("hardhat");

const ROOT_DIR = path.resolve(__dirname, "..", "..");
const PDF_DIR = path.join(ROOT_DIR, "data", "pdfs");
const EVIDENCE_DIR = path.join(ROOT_DIR, "evidence");

function sha256Hex(buffer) {
  return "0x" + crypto.createHash("sha256").update(buffer).digest("hex");
}

function countDiffHexChars(hashA, hashB) {
  const a = hashA.replace(/^0x/, "");
  const b = hashB.replace(/^0x/, "");
  let diff = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) diff++;
  }
  return diff;
}

function generatePdfHashEvidence() {
  const fileNames = [
    "van_bang_goc.pdf",
    "van_bang_sua_1_byte.pdf",
    "van_bang_chua_cap.pdf",
    "van_bang_bi_thu_hoi.pdf",
  ];

  const files = {};
  const buffers = {};
  for (const name of fileNames) {
    const buf = fs.readFileSync(path.join(PDF_DIR, name));
    buffers[name] = buf;
    files[name] = {
      sizeBytes: buf.length,
      magicHeader: buf.subarray(0, 5).toString("ascii"),
      sha256: sha256Hex(buf),
    };
  }

  const orig = buffers["van_bang_goc.pdf"];
  const tampered = buffers["van_bang_sua_1_byte.pdf"];
  const differingOffsets = [];
  for (let i = 0; i < Math.min(orig.length, tampered.length); i++) {
    if (orig[i] !== tampered[i]) {
      differingOffsets.push({
        offset: i,
        originalByteHex: "0x" + orig[i].toString(16).padStart(2, "0"),
        originalChar: String.fromCharCode(orig[i]),
        tamperedByteHex: "0x" + tampered[i].toString(16).padStart(2, "0"),
        tamperedChar: String.fromCharCode(tampered[i]),
      });
    }
  }

  const hexCharsChanged = countDiffHexChars(
    files["van_bang_goc.pdf"].sha256,
    files["van_bang_sua_1_byte.pdf"].sha256
  );

  const report = {
    _author: "Phùng Đình Tuấn Kiệt",
    generatedAt: new Date().toISOString(),
    files,
    avalancheComparison: {
      originalFile: "van_bang_goc.pdf",
      tamperedFile: "van_bang_sua_1_byte.pdf",
      sameByteLength: orig.length === tampered.length,
      byteDifferenceCount: differingOffsets.length,
      differingOffsets,
      sha256HexCharsChanged: `${hexCharsChanged}/64`,
    },
  };

  fs.writeFileSync(
    path.join(EVIDENCE_DIR, "pdf-hashes.json"),
    JSON.stringify(report, null, 2) + "\n",
    "utf8"
  );
  return report;
}

function generateTestResultsEvidence() {
  const output = execSync("npx hardhat test tests/DiplomaRegistry.test.js", {
    cwd: ROOT_DIR,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });

  const header = [
    "# Minh chung kiem thu tu dong — DT28 DiplomaRegistry",
    "# Tac gia: Phung Dinh Tuan Kiet",
    `# Thoi gian chay: ${new Date().toISOString()}`,
    "# Lenh chay: npx hardhat test tests/DiplomaRegistry.test.js",
    "================================================================",
    "",
  ].join("\n");

  fs.writeFileSync(path.join(EVIDENCE_DIR, "test-results.txt"), header + output, "utf8");
}

async function generateDemoScenariosEvidence(hashReport) {
  const [owner, facultyIssuer, attacker] = await hre.ethers.getSigners();
  const Factory = await hre.ethers.getContractFactory("DiplomaRegistry");
  const registry = await Factory.deploy();
  await registry.waitForDeployment();
  const address = await registry.getAddress();

  const statusName = (s) => ["NOT_FOUND", "VALID", "REVOKED"][Number(s)] || "UNKNOWN";

  const lines = [
    "================================================================",
    "MINH CHUNG KICH BAN THUC NGHIEM — DT28 DIPLOMA VERIFICATION",
    "Tac gia: Phung Dinh Tuan Kiet",
    `Thoi gian: ${new Date().toISOString()}`,
    `Hop dong (Hardhat local in-process): ${address}`,
    `Vi Nha truong (Owner): ${owner.address}`,
    `Vi Phong Dao tao (Issuer #2): ${facultyIssuer.address}`,
    `Vi Ke la (Attacker): ${attacker.address}`,
    "================================================================",
    "",
  ];

  // 1. Uy quyen Phong Dao tao & cap van bang goc
  await (await registry.connect(owner).addIssuer(facultyIssuer.address)).wait();
  const hashGoc = hashReport.files["van_bang_goc.pdf"].sha256;
  const issueTx = await registry.connect(facultyIssuer).issue(hashGoc);
  await issueTx.wait();
  lines.push("[Kich ban 1] Cap van bang goc (van_bang_goc.pdf) bang vi Phong Dao tao:");
  lines.push(`  - SHA-256: ${hashGoc}`);
  lines.push(`  - TxHash:  ${issueTx.hash}`);
  lines.push(`  - Calldata size: ${(issueTx.data.length - 2) / 2} bytes (4B selector + 32B hash, 0 PII)`);
  lines.push("");

  // 2. Xac thuc ban goc -> VALID
  const recValid = await registry.verify(hashGoc);
  lines.push("[Kich ban 2] Nha tuyen dung xac thuc van_bang_goc.pdf:");
  lines.push(`  - Ket qua: ${statusName(recValid.status)}`);
  lines.push(`  - Vi cap:  ${recValid.issuer}`);
  lines.push(`  - Moc cap: ${recValid.issuedAt.toString()}`);
  lines.push("");

  // 3. Xac thuc ban sua 1 byte -> NOT_FOUND
  const hashTampered = hashReport.files["van_bang_sua_1_byte.pdf"].sha256;
  const recTampered = await registry.verify(hashTampered);
  lines.push("[Kich ban 3] Tan cong sua dung 1 byte trong PDF (van_bang_sua_1_byte.pdf):");
  lines.push(`  - SHA-256 moi: ${hashTampered}`);
  lines.push(`  - So ky tu hex doi: ${hashReport.avalancheComparison.sha256HexCharsChanged}`);
  lines.push(`  - Ket qua verify: ${statusName(recTampered.status)} (Phat hien gia mao)`);
  lines.push("");

  // 4. Tan cong sai quyen: vi ke la goi issue() -> bi chan UnauthorizedIssuer
  const hashUnissued = hashReport.files["van_bang_chua_cap.pdf"].sha256;
  lines.push("[Kich ban 4] Tan cong sai quyen: Vi Ke la co gang cap van_bang_chua_cap.pdf:");
  try {
    await registry.connect(attacker).issue(hashUnissued);
    lines.push("  - LOI: Giao dich khong bi chan!");
  } catch (err) {
    lines.push(`  - Phong thu thanh cong: Hop dong tu choi giao dich (${err.message.split("\n")[0]})`);
  }
  lines.push("");

  // 5. Thu hoi van bang -> REVOKED
  const hashRevoke = hashReport.files["van_bang_bi_thu_hoi.pdf"].sha256;
  await (await registry.connect(owner).issue(hashRevoke)).wait();
  const revokeTx = await registry.connect(owner).revoke(hashRevoke);
  await revokeTx.wait();
  const recRevoked = await registry.verify(hashRevoke);
  lines.push("[Kich ban 5] Cap va thu hoi van_bang_bi_thu_hoi.pdf:");
  lines.push(`  - SHA-256:    ${hashRevoke}`);
  lines.push(`  - Revoke Tx:  ${revokeTx.hash}`);
  lines.push(`  - Ket qua:    ${statusName(recRevoked.status)}`);
  lines.push(`  - Vi thu hoi: ${recRevoked.revokedBy}`);
  lines.push(`  - Moc thu hoi: ${recRevoked.revokedAt.toString()}`);

  fs.writeFileSync(path.join(EVIDENCE_DIR, "demo-scenarios.log"), lines.join("\n") + "\n", "utf8");
}

async function main() {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  const hashReport = generatePdfHashEvidence();
  generateTestResultsEvidence();
  await generateDemoScenariosEvidence(hashReport);
  console.log("Generated evidence files in evidence/:");
  console.log(" - evidence/pdf-hashes.json");
  console.log(" - evidence/test-results.txt");
  console.log(" - evidence/demo-scenarios.log");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
