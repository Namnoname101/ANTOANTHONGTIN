/**
 * @author Phùng Đình Tuấn Kiệt
 * @file data/generate-sample-pdfs.js
 * @description Sinh bo 4 tep PDF van bang mau voi du lieu gia lap 100% (khong PII that):
 *              ban goc, ban sua dung 1 byte, ban chua cap va ban dung cho kich ban thu hoi.
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PDF_DIR = path.resolve(__dirname, "pdfs");

function escapePdfText(text) {
  return String(text).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

/**
 * Tao tep PDF 1.4 toi gian hop le, mo duoc bang trinh doc PDF thong thuong.
 * @param {string[]} lines Danh sach dong van ban ASCII hien thi tren trang A4.
 * @returns {Buffer}
 */
function buildMinimalPdf(lines) {
  const textOps = [
    "BT",
    "/F1 18 Tf",
    "72 750 Td",
    `(${escapePdfText(lines[0] || "")}) Tj`,
    "/F1 12 Tf",
  ];

  for (let i = 1; i < lines.length; i++) {
    textOps.push("0 -24 Td");
    textOps.push(`(${escapePdfText(lines[i])}) Tj`);
  }
  textOps.push("ET");

  const streamContent = textOps.join("\n") + "\n";
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    `5 0 obj\n<< /Length ${Buffer.byteLength(streamContent, "ascii")} >>\nstream\n${streamContent}endstream\nendobj\n`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "ascii"));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, "ascii");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }

  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "ascii");
}

function generateSamplePdfs() {
  fs.mkdirSync(PDF_DIR, { recursive: true });

  const originalPdf = buildMinimalPdf([
    "BANG TOT NGHIEP DAI HOC (MAU GIA LAP - DT28)",
    "Don vi cap: Dai hoc Demo ATTT (Khong phai van bang that)",
    "Ho va ten: NGUYEN VAN MAU",
    "Ma so sinh vien: SV000001",
    "Chuyen nganh: An toan thong tin",
    "Xep loai tot nghiep: GIOI",
    "So hieu van bang: DT28-2026-0001",
    "Luu y: Du lieu gia lap dung cho thuc nghiem xac thuc SHA-256.",
  ]);

  // Sua dung 1 byte: thay 'DT28-2026-0001' thanh 'DT28-2026-0002' (cung kich thuoc)
  const tamperedPdf = Buffer.from(originalPdf);
  const marker = Buffer.from("DT28-2026-0001", "ascii");
  const markerIndex = tamperedPdf.indexOf(marker);
  if (markerIndex === -1) {
    throw new Error("Khong tim thay vi tri sua 1 byte trong van_bang_goc.pdf");
  }
  const targetByteOffset = markerIndex + marker.length - 1; // ky tu '1' (0x31) -> '2' (0x32)
  tamperedPdf[targetByteOffset] = 0x32;

  const unissuedPdf = buildMinimalPdf([
    "BANG TOT NGHIEP DAI HOC (MAU GIA LAP - DT28)",
    "Don vi cap: Dai hoc Demo ATTT (Khong phai van bang that)",
    "Ho va ten: TRAN THI DEMO",
    "Ma so sinh vien: SV000002",
    "Chuyen nganh: Khoa hoc may tinh",
    "Xep loai tot nghiep: KHA",
    "So hieu van bang: DT28-2026-0099",
    "Trang thai mau: Chua tung duoc cap tren hop dong thong minh.",
  ]);

  const revokedPdf = buildMinimalPdf([
    "BANG TOT NGHIEP DAI HOC (MAU GIA LAP - DT28)",
    "Don vi cap: Dai hoc Demo ATTT (Khong phai van bang that)",
    "Ho va ten: LE VAN THUHOI",
    "Ma so sinh vien: SV000003",
    "Chuyen nganh: Mang may tinh va truyen thong",
    "Xep loai tot nghiep: GIOI",
    "So hieu van bang: DT28-2026-0003",
    "Trang thai mau: Dung cho kich ban cap roi thu hoi (REVOKED).",
  ]);

  const files = {
    "van_bang_goc.pdf": originalPdf,
    "van_bang_sua_1_byte.pdf": tamperedPdf,
    "van_bang_chua_cap.pdf": unissuedPdf,
    "van_bang_bi_thu_hoi.pdf": revokedPdf,
  };

  const summary = {};
  for (const [name, buf] of Object.entries(files)) {
    fs.writeFileSync(path.join(PDF_DIR, name), buf);
    summary[name] = {
      sizeBytes: buf.length,
      sha256: "0x" + crypto.createHash("sha256").update(buf).digest("hex"),
    };
  }

  return { targetByteOffset, summary };
}

if (require.main === module) {
  const { targetByteOffset, summary } = generateSamplePdfs();
  console.log("Generated 4 synthetic sample PDFs in data/pdfs/:");
  for (const [name, info] of Object.entries(summary)) {
    console.log(` - ${name} (${info.sizeBytes} bytes): ${info.sha256}`);
  }
  console.log(`1-byte tamper offset between goc & sua_1_byte: byte #${targetByteOffset}`);
}

module.exports = { buildMinimalPdf, generateSamplePdfs };
