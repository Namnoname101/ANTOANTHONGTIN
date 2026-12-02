/**
 * @author Nguyễn Văn Linh
 * @file src/web/js/validation.js
 * @description Kiem tra hop le dau vao phia web: tep PDF (kich thuoc, duoi file, magic bytes %PDF-),
 *              ma bam SHA-256 bytes32 va dia chi vi Ethereum.
 */

import { hasPdfHeader, sha256HexFromBuffer } from "./hasher.js";

export const MAX_PDF_BYTES = 20 * 1024 * 1024; // 20 MB

const HASH_REGEX = /^0x[0-9a-fA-F]{64}$/;
const ZERO_HASH = "0x" + "0".repeat(64);
const ZERO_ADDRESS = "0x" + "0".repeat(40);

/**
 * Kiem tra metadata tep PDF truoc khi doc noi dung vao RAM (chan nhanh tep rong / >20MB / sai duoi).
 * @param {{ name?: string, size?: number } | null} file
 * @returns {{ ok: boolean, error?: string }}
 */
export function validatePdfMetadata(file) {
  if (!file) {
    return { ok: false, error: "Vui lòng chọn một tệp văn bằng định dạng PDF." };
  }

  const name = String(file.name || "");
  if (!/\.pdf$/i.test(name)) {
    return { ok: false, error: "Sai định dạng tệp: hệ thống chỉ chấp nhận tệp có phần mở rộng .pdf." };
  }

  if (typeof file.size !== "number" || file.size <= 0) {
    return { ok: false, error: "Tệp PDF đang rỗng (0 byte), không thể tính mã băm xác thực." };
  }

  if (file.size > MAX_PDF_BYTES) {
    return { ok: false, error: "Tệp vượt quá giới hạn dung lượng 20 MB." };
  }

  return { ok: true };
}

/**
 * Kiem tra tep PDF truoc khi bam SHA-256 va gui truy van.
 * @param {{ name?: string, size?: number } | null} file
 * @param {ArrayBuffer | null} arrayBuffer
 * @returns {{ ok: boolean, error?: string }}
 */
export function validatePdfFile(file, arrayBuffer) {
  const metaCheck = validatePdfMetadata(file);
  if (!metaCheck.ok) {
    return metaCheck;
  }

  if (!arrayBuffer || !hasPdfHeader(arrayBuffer)) {
    return {
      ok: false,
      error: "Nội dung tệp không phải chuẩn PDF hợp lệ (thiếu chữ ký đầu tệp %PDF-). Có thể tệp bị đổi đuôi giả mạo.",
    };
  }

  return { ok: true };
}

/**
 * Kiem tra metadata truoc, doc tep dung 1 lan duy nhat, kiem tra %PDF- va tinh SHA-256.
 * @param {File | { name: string, size: number, arrayBuffer: () => Promise<ArrayBuffer> } | null} file
 * @returns {Promise<{ ok: boolean, hash?: string, size?: number, name?: string, error?: string }>}
 */
export async function validateAndHashPdfFile(file) {
  const metaCheck = validatePdfMetadata(file);
  if (!metaCheck.ok) {
    return metaCheck;
  }

  const arrayBuffer = await file.arrayBuffer();
  const contentCheck = validatePdfFile(file, arrayBuffer);
  if (!contentCheck.ok) {
    return contentCheck;
  }

  const hash = await sha256HexFromBuffer(arrayBuffer);
  return {
    ok: true,
    hash,
    size: file.size,
    name: file.name,
  };
}

/**
 * Chi hien thi ten tep PDF neu ma bam dang xac thuc trung khop voi tep vua bam gan nhat.
 * @param {string} verifiedHash
 * @param {string} lastFileHash
 * @param {string} lastFileName
 * @returns {string}
 */
export function resolveVerifiedFileName(verifiedHash, lastFileHash, lastFileName) {
  if (!lastFileName || !lastFileHash) return "";
  return String(verifiedHash || "").trim().toLowerCase() === String(lastFileHash).trim().toLowerCase()
    ? lastFileName
    : "";
}

/**
 * Kiem tra va chuan hoa ma bam SHA-256 dang bytes32 (0x + 64 ky tu hex).
 * @param {string} input
 * @returns {{ ok: boolean, normalized?: string, error?: string }}
 */
export function validateDocHash(input) {
  const trimmed = String(input || "").trim();
  if (!trimmed) {
    return { ok: false, error: "Vui lòng nhập hoặc tạo mã băm SHA-256 (0x + 64 ký tự hex)." };
  }
  if (!HASH_REGEX.test(trimmed)) {
    return {
      ok: false,
      error: "Mã băm SHA-256 không đúng định dạng bytes32 (phải bắt đầu bằng 0x và dài đúng 66 ký tự hex).",
    };
  }
  const normalized = trimmed.toLowerCase();
  if (normalized === ZERO_HASH) {
    return { ok: false, error: "Mã băm toàn số 0 (0x00...00) không hợp lệ." };
  }
  return { ok: true, normalized };
}

/**
 * Kiem tra dia chi vi Ethereum.
 * @param {string} input
 * @param {(addr: string) => boolean} [isAddressFn]
 * @returns {{ ok: boolean, normalized?: string, error?: string }}
 */
export function validateAddress(input, isAddressFn) {
  const trimmed = String(input || "").trim();
  if (!trimmed) {
    return { ok: false, error: "Vui lòng nhập địa chỉ ví Ethereum (0x...)." };
  }

  const validFormat =
    typeof isAddressFn === "function" ? isAddressFn(trimmed) : /^0x[0-9a-fA-F]{40}$/.test(trimmed);

  if (!validFormat) {
    return { ok: false, error: "Địa chỉ ví Ethereum không hợp lệ." };
  }

  if (trimmed.toLowerCase() === ZERO_ADDRESS) {
    return { ok: false, error: "Không thể sử dụng địa chỉ ví rỗng (0x0000...0000)." };
  }

  return { ok: true, normalized: trimmed };
}
