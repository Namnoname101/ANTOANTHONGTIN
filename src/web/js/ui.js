/**
 * @author Nguyễn Văn Linh
 * @file src/web/js/ui.js
 * @description Dieu khien giao dien web DT28: chuyen tab, chon vi demo/MetaMask,
 *              xu ly tep PDF, hien thi 4 tinh huong Verify va so sanh hieu ung tuyet lo 1 byte.
 */

import * as ethers from "/vendor/ethers.min.js";
import { computeHashDiff } from "./hasher.js";
import {
  validateAndHashPdfFile,
  validateDocHash,
  validateAddress,
  resolveVerifiedFileName,
} from "./validation.js";
import { createDiplomaClient } from "./contract.js";

const client = createDiplomaClient({ ethersLib: ethers });

const $ = (id) => document.getElementById(id);

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatTimestamp(unixSeconds) {
  if (!unixSeconds || Number(unixSeconds) === 0) return "—";
  const d = new Date(Number(unixSeconds) * 1000);
  return d.toLocaleString("vi-VN");
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} byte`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function setAlert(el, message, visible = true) {
  if (!visible || !message) {
    el.classList.add("hidden");
    el.textContent = "";
    return;
  }
  el.textContent = message;
  el.classList.remove("hidden");
}

function renderStatusBar() {
  const state = client.getState();
  const dot = $("network-dot");
  const label = $("network-label");

  dot.className = "dot " + (state.nodeOnline && state.contractDeployed ? "dot-online" : "dot-offline");
  if (state.nodeOnline && state.contractDeployed) {
    label.textContent = `${state.networkName} (chainId ${state.chainId})`;
  } else if (state.nodeOnline) {
    label.textContent = "Chưa deploy hợp đồng";
  } else {
    label.textContent = "Mạng offline";
  }

  $("contract-address-display").textContent = state.contractAddress || "—";
  $("connected-address-display").textContent = state.connectedAddress || "Chưa kết nối";
  $("admin-owner-address").textContent = state.ownerAddress || "—";

  const roleBadge = $("role-badge");
  if (!state.connectedAddress) {
    roleBadge.textContent = "Chỉ đọc";
    roleBadge.className = "role-badge role-neutral";
  } else if (state.isOwner) {
    roleBadge.textContent = "Admin & Issuer";
    roleBadge.className = "role-badge role-owner";
  } else if (state.isIssuer) {
    roleBadge.textContent = "Issuer (Được ủy quyền)";
    roleBadge.className = "role-badge role-issuer";
  } else {
    roleBadge.textContent = "Không có quyền cấp/thu hồi";
    roleBadge.className = "role-badge role-unauth";
  }

  setAlert($("global-banner"), state.diagnosticError, Boolean(state.diagnosticError));
}

function populateLocalAccounts() {
  const state = client.getState();
  const select = $("local-account-select");
  select.innerHTML = "";

  if (!state.demoAccounts.length) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "Không tìm thấy danh sách ví demo";
    select.appendChild(opt);
    return;
  }

  for (const acc of state.demoAccounts) {
    const opt = document.createElement("option");
    opt.value = acc.address;
    opt.textContent = acc.label;
    if (state.connectedAddress && acc.address.toLowerCase() === state.connectedAddress.toLowerCase()) {
      opt.selected = true;
    }
    select.appendChild(opt);
  }
}

function setupTabs() {
  const buttons = Array.from(document.querySelectorAll(".tab-btn"));
  const panels = {
    verify: $("panel-verify"),
    issue: $("panel-issue"),
    revoke: $("panel-revoke"),
    admin: $("panel-admin"),
  };

  for (const btn of buttons) {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      for (const b of buttons) {
        const isActive = b.dataset.tab === target;
        b.classList.toggle("active", isActive);
        b.setAttribute("aria-selected", String(isActive));
      }
      for (const [key, panel] of Object.entries(panels)) {
        panel.classList.toggle("hidden", key !== target);
      }
    });
  }
}

async function processPdfFile(file) {
  return validateAndHashPdfFile(file);
}

function renderVerifyResult(docHash, record, fileName) {
  const box = $("verify-result");
  box.classList.remove("hidden", "result-valid", "result-revoked", "result-not-found");

  let badgeClass = "badge-not-found";
  let cardClass = "result-not-found";
  let badgeText = "NOT_FOUND";
  let titleText = "Không tìm thấy mã băm trên blockchain";
  let descText =
    "Văn bằng này CHƯA TỪNG ĐƯỢC CẤP trên hệ thống hoặc tệp PDF đã bị chỉnh sửa (chỉ cần đổi 1 byte sẽ làm thay đổi toàn bộ mã băm SHA-256).";

  if (record.status === "VALID") {
    badgeClass = "badge-valid";
    cardClass = "result-valid";
    badgeText = "VALID — HỢP LỆ";
    titleText = "Văn bằng khớp chính xác với bản ghi trên chuỗi";
    descText = "Mã băm SHA-256 trùng khớp và đang còn hiệu lực do ví nhà trường được ủy quyền cấp.";
  } else if (record.status === "REVOKED") {
    badgeClass = "badge-revoked";
    cardClass = "result-revoked";
    badgeText = "REVOKED — ĐÃ THU HỒI";
    titleText = "Văn bằng đã từng được cấp nhưng đã bị thu hồi";
    descText = "Văn bằng này không còn hiệu lực sử dụng.";
  }

  box.classList.add(cardClass);

  const fileRow = fileName
    ? `<dt>Tệp PDF kiểm tra</dt><dd>${escapeHtml(fileName)}</dd>`
    : "";
  const issuerRows =
    record.status !== "NOT_FOUND"
      ? `
        <dt>Ví cấp (Issuer)</dt><dd>${escapeHtml(record.issuer)}</dd>
        <dt>Thời điểm cấp</dt><dd>${escapeHtml(formatTimestamp(record.issuedAt))}</dd>
      `
      : "";
  const revokeRows =
    record.status === "REVOKED"
      ? `
        <dt>Ví thu hồi</dt><dd>${escapeHtml(record.revokedBy)}</dd>
        <dt>Thời điểm thu hồi</dt><dd>${escapeHtml(formatTimestamp(record.revokedAt))}</dd>
      `
      : "";

  box.innerHTML = `
    <div class="result-header">
      <span class="status-badge ${badgeClass}">${badgeText}</span>
      <h3 class="result-title">${titleText}</h3>
    </div>
    <p class="result-desc">${descText}</p>
    <dl class="detail-list">
      ${fileRow}
      <dt>Mã băm SHA-256</dt><dd>${escapeHtml(docHash)}</dd>
      ${issuerRows}
      ${revokeRows}
    </dl>
  `;
}

function setupVerifyTab() {
  const dropzone = $("verify-dropzone");
  const fileInput = $("verify-file-input");
  const hashInput = $("verify-hash-input");
  const fileMeta = $("verify-file-meta");
  const errorBox = $("verify-error");
  const resultBox = $("verify-result");
  let lastFileName = "";
  let lastFileHash = "";

  async function runVerify(docHash, fileName = "") {
    setAlert(errorBox, "", false);
    const check = validateDocHash(docHash);
    if (!check.ok) {
      resultBox.classList.add("hidden");
      setAlert(errorBox, check.error, true);
      return;
    }
    hashInput.value = check.normalized;
    try {
      const rec = await client.verify(check.normalized);
      const displayFileName =
        fileName || resolveVerifiedFileName(check.normalized, lastFileHash, lastFileName);
      renderVerifyResult(check.normalized, rec, displayFileName);
    } catch (err) {
      resultBox.classList.add("hidden");
      setAlert(errorBox, err.message, true);
    }
  }

  async function handlePickedFile(file) {
    setAlert(errorBox, "", false);
    const res = await processPdfFile(file);
    if (!res.ok) {
      lastFileName = "";
      lastFileHash = "";
      fileMeta.textContent = "Tệp không hợp lệ";
      resultBox.classList.add("hidden");
      setAlert(errorBox, res.error, true);
      return;
    }
    lastFileName = res.name;
    lastFileHash = res.hash;
    fileMeta.textContent = `${res.name} (${formatBytes(res.size)}) — đã băm SHA-256 cục bộ`;
    hashInput.value = res.hash;
    await runVerify(res.hash, res.name);
  }

  hashInput.addEventListener("input", () => {
    if (hashInput.value.trim().toLowerCase() !== lastFileHash) {
      lastFileName = "";
      lastFileHash = "";
    }
  });

  fileInput.addEventListener("change", async () => {
    if (fileInput.files && fileInput.files[0]) {
      await handlePickedFile(fileInput.files[0]);
    }
  });

  ["dragenter", "dragover"].forEach((evt) => {
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.add("dragover");
    });
  });

  ["dragleave", "drop"].forEach((evt) => {
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.remove("dragover");
    });
  });

  dropzone.addEventListener("drop", async (e) => {
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) {
      await handlePickedFile(file);
    }
  });

  $("verify-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    await runVerify(hashInput.value);
  });

  // Avalanche 1-byte comparison panel
  const compareState = { a: null, b: null };

  function renderComparison() {
    const out = $("compare-output");
    if (!compareState.a || !compareState.b) {
      out.classList.add("hidden");
      return;
    }
    const diff = computeHashDiff(compareState.a.hash, compareState.b.hash);
    const rawA = compareState.a.hash.slice(2);
    const rawB = compareState.b.hash.slice(2);
    let highlightedB = "0x";
    for (let i = 0; i < rawB.length; i++) {
      highlightedB += diff.diffMask[i]
        ? `<span class="char-diff">${escapeHtml(rawB[i])}</span>`
        : escapeHtml(rawB[i]);
    }

    out.classList.remove("hidden");
    out.innerHTML = diff.identical
      ? `<strong>Hai tệp hoàn toàn giống nhau:</strong> mã băm SHA-256 trùng khớp 64/64 ký tự hex.`
      : `
        <div><strong>Phát hiện thay đổi (Hiệu ứng tuyết lở SHA-256):</strong> khác nhau <strong>${diff.diffHexChars}/${diff.totalHexChars}</strong> ký tự hex dù kích thước ${compareState.a.size} byte vs ${compareState.b.size} byte.</div>
        <div class="hash-box">Bản 1: 0x${escapeHtml(rawA)}</div>
        <div class="hash-box">Bản 2: ${highlightedB}</div>
      `;
  }

  async function onCompareFile(slot, file, hashBoxId) {
    setAlert($("compare-error"), "", false);
    const res = await processPdfFile(file);
    if (!res.ok) {
      compareState[slot] = null;
      $(hashBoxId).textContent = "Tệp không hợp lệ";
      setAlert($("compare-error"), res.error, true);
      renderComparison();
      return;
    }
    compareState[slot] = res;
    $(hashBoxId).textContent = `${res.hash} (${res.size} byte)`;
    renderComparison();
  }

  $("compare-file-a").addEventListener("change", (e) => {
    if (e.target.files[0]) onCompareFile("a", e.target.files[0], "compare-hash-a");
  });
  $("compare-file-b").addEventListener("change", (e) => {
    if (e.target.files[0]) onCompareFile("b", e.target.files[0], "compare-hash-b");
  });
}

function setupIssueTab() {
  const fileInput = $("issue-file-input");
  const fileMeta = $("issue-file-meta");
  const hashPreview = $("issue-hash-preview");
  const errorBox = $("issue-error");
  const resultBox = $("issue-result");
  const submitBtn = $("btn-issue-submit");

  fileInput.addEventListener("change", async () => {
    setAlert(errorBox, "", false);
    setAlert(resultBox, "", false);
    const file = fileInput.files && fileInput.files[0];
    const res = await processPdfFile(file);
    if (!res.ok) {
      hashPreview.value = "";
      fileMeta.textContent = "Tệp không hợp lệ";
      setAlert(errorBox, res.error, true);
      return;
    }
    fileMeta.textContent = `${res.name} (${formatBytes(res.size)}) — chỉ gửi mã băm lên chuỗi`;
    hashPreview.value = res.hash;
  });

  $("issue-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    setAlert(errorBox, "", false);
    setAlert(resultBox, "", false);

    const check = validateDocHash(hashPreview.value);
    if (!check.ok) {
      setAlert(errorBox, "Vui lòng chọn một tệp PDF hợp lệ trước khi cấp văn bằng.", true);
      return;
    }

    submitBtn.disabled = true;
    try {
      const receipt = await client.issue(check.normalized);
      setAlert(
        resultBox,
        `Cấp văn bằng thành công (trạng thái VALID). Mã băm: ${check.normalized} | TxHash: ${receipt.txHash}`,
        true
      );
      renderStatusBar();
    } catch (err) {
      setAlert(errorBox, err.message, true);
    } finally {
      submitBtn.disabled = false;
    }
  });
}

function setupRevokeTab() {
  const fileInput = $("revoke-file-input");
  const hashInput = $("revoke-hash-input");
  const errorBox = $("revoke-error");
  const resultBox = $("revoke-result");
  const submitBtn = $("btn-revoke-submit");

  fileInput.addEventListener("change", async () => {
    setAlert(errorBox, "", false);
    setAlert(resultBox, "", false);
    const file = fileInput.files && fileInput.files[0];
    const res = await processPdfFile(file);
    if (!res.ok) {
      setAlert(errorBox, res.error, true);
      return;
    }
    hashInput.value = res.hash;
  });

  $("revoke-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    setAlert(errorBox, "", false);
    setAlert(resultBox, "", false);

    const check = validateDocHash(hashInput.value);
    if (!check.ok) {
      setAlert(errorBox, check.error, true);
      return;
    }

    submitBtn.disabled = true;
    try {
      const receipt = await client.revoke(check.normalized);
      setAlert(
        resultBox,
        `Đã thu hồi văn bằng (chuyển sang REVOKED). Mã băm: ${check.normalized} | TxHash: ${receipt.txHash}`,
        true
      );
      renderStatusBar();
    } catch (err) {
      setAlert(errorBox, err.message, true);
    } finally {
      submitBtn.disabled = false;
    }
  });
}

function setupAdminTab() {
  const addrInput = $("admin-issuer-input");
  const errorBox = $("admin-error");
  const resultBox = $("admin-result");

  async function runAdminAction(action) {
    setAlert(errorBox, "", false);
    setAlert(resultBox, "", false);

    const check = validateAddress(addrInput.value, ethers.isAddress);
    if (!check.ok) {
      setAlert(errorBox, check.error, true);
      return;
    }

    try {
      if (action === "check") {
        const authorized = await client.isIssuer(check.normalized);
        setAlert(
          resultBox,
          authorized
            ? `Ví ${check.normalized} ĐANG CÓ QUYỀN cấp và thu hồi văn bằng.`
            : `Ví ${check.normalized} KHÔNG có quyền cấp/thu hồi văn bằng.`,
          true
        );
      } else if (action === "add") {
        const receipt = await client.addIssuer(check.normalized);
        setAlert(
          resultBox,
          `Đã cấp quyền Issuer cho ví ${check.normalized}. TxHash: ${receipt.txHash}`,
          true
        );
        renderStatusBar();
      } else if (action === "remove") {
        const receipt = await client.removeIssuer(check.normalized);
        setAlert(
          resultBox,
          `Đã gỡ quyền Issuer của ví ${check.normalized}. TxHash: ${receipt.txHash}`,
          true
        );
        renderStatusBar();
      }
    } catch (err) {
      setAlert(errorBox, err.message, true);
    }
  }

  $("btn-check-issuer").addEventListener("click", () => runAdminAction("check"));
  $("btn-add-issuer").addEventListener("click", () => runAdminAction("add"));
  $("btn-remove-issuer").addEventListener("click", () => runAdminAction("remove"));
}

function setupWalletControls() {
  const modeSelect = $("wallet-mode-select");
  const localSelect = $("local-account-select");
  const mmBtn = $("btn-connect-metamask");

  modeSelect.addEventListener("change", async () => {
    const mode = modeSelect.value;
    const isMetaMask = mode === "metamask";
    localSelect.classList.toggle("hidden", isMetaMask);
    mmBtn.classList.toggle("hidden", !isMetaMask);

    if (isMetaMask) {
      client.disconnectWallet("metamask");
      renderStatusBar();
      return;
    }

    if (localSelect.value) {
      try {
        await client.connectLocalAccount(localSelect.value);
        renderStatusBar();
      } catch (err) {
        setAlert($("global-banner"), err.message, true);
      }
    }
  });

  localSelect.addEventListener("change", async () => {
    if (!localSelect.value) return;
    try {
      await client.connectLocalAccount(localSelect.value);
      renderStatusBar();
    } catch (err) {
      setAlert($("global-banner"), err.message, true);
    }
  });

  mmBtn.addEventListener("click", async () => {
    try {
      await client.connectMetaMask();
      renderStatusBar();
    } catch (err) {
      setAlert($("global-banner"), err.message, true);
    }
  });
}

async function bootstrap() {
  setupTabs();
  setupWalletControls();
  setupVerifyTab();
  setupIssueTab();
  setupRevokeTab();
  setupAdminTab();

  try {
    await client.init();
    populateLocalAccounts();
    renderStatusBar();
  } catch (err) {
    setAlert($("global-banner"), err.message, true);
  }
}

bootstrap();
