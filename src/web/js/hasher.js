/**
 * @author Trương Công Quảng Đại
 * @file src/web/js/hasher.js
 * @description Kiem tra header PDF (%PDF-) va tinh ma bam SHA-256 cuc bo ngay tren trinh duyet
 *              bang Web Crypto API (tep PDF goc khong roi khoi may nguoi dung).
 */

const PDF_MAGIC_BYTES = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-

/**
 * Kiem tra 5 byte dau cua tep co khop magic bytes %PDF- hay khong.
 * @param {ArrayBuffer} arrayBuffer
 * @returns {boolean}
 */
export function hasPdfHeader(arrayBuffer) {
  if (!(arrayBuffer instanceof ArrayBuffer) || arrayBuffer.byteLength < PDF_MAGIC_BYTES.length) {
    return false;
  }
  const view = new Uint8Array(arrayBuffer, 0, PDF_MAGIC_BYTES.length);
  for (let i = 0; i < PDF_MAGIC_BYTES.length; i++) {
    if (view[i] !== PDF_MAGIC_BYTES[i]) {
      return false;
    }
  }
  return true;
}

/**
 * Tinh ma bam SHA-256 (bytes32 dang 0x + 64 ky tu hex chu thuong) tu ArrayBuffer.
 * @param {ArrayBuffer} arrayBuffer
 * @returns {Promise<string>}
 */
export async function sha256HexFromBuffer(arrayBuffer) {
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (!subtle) {
    throw new Error("Trình duyệt không hỗ trợ Web Crypto API (crypto.subtle).");
  }
  const digest = await subtle.digest("SHA-256", arrayBuffer);
  const bytes = new Uint8Array(digest);
  let hex = "0x";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Doc tep File va tinh ma bam SHA-256 cuc bo.
 * @param {File} file
 * @returns {Promise<{ hash: string, size: number, name: string, arrayBuffer: ArrayBuffer }>}
 */
export async function hashFileSha256(file) {
  const arrayBuffer = await file.arrayBuffer();
  const hash = await sha256HexFromBuffer(arrayBuffer);
  return {
    hash,
    size: file.size,
    name: file.name,
    arrayBuffer,
  };
}

/**
 * So sanh 2 ma bam SHA-256 de minh hoa hieu ung tuyet lo (Avalanche Effect) khi sua 1 byte.
 * @param {string} hashA
 * @param {string} hashB
 * @returns {{ identical: boolean, diffHexChars: number, totalHexChars: number, diffMask: boolean[] }}
 */
export function computeHashDiff(hashA, hashB) {
  const a = String(hashA || "").trim().toLowerCase().replace(/^0x/, "");
  const b = String(hashB || "").trim().toLowerCase().replace(/^0x/, "");
  const totalHexChars = Math.max(a.length, b.length, 64);
  const diffMask = [];
  let diffHexChars = 0;

  for (let i = 0; i < totalHexChars; i++) {
    const isDiff = a[i] !== b[i];
    diffMask.push(isDiff);
    if (isDiff) diffHexChars++;
  }

  return {
    identical: diffHexChars === 0 && a.length === 64 && b.length === 64,
    diffHexChars,
    totalHexChars,
    diffMask,
  };
}
