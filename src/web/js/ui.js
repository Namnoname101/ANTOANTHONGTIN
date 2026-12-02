/**
 * @author Nguyễn Văn Linh
 * @file src/web/js/ui.js
 * @description Dieu khien giao dien web DT28: chuyen tab (ho tro phim mui ten), chon vi demo/MetaMask,
 *              gop luong Cap/Thu hoi + danh sach van bang on-chain va bang phan quyen vi 1-click.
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

function shortHex(hex, head = 6, tail = 4) {
  const s = String(hex || "");
  if (s.length <= head + tail + 3) return s;
  return `${s.slice(0, head + 2)}...${s.slice(-tail)}`;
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

async function copyTextWithFeedback(text, buttonEl) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    if (buttonEl) {
      const original = buttonEl.textContent;
      buttonEl.textContent = "Đã chép!";
      buttonEl.disabled = true;
      setTimeout(() => {
        buttonEl.textContent = original;
        buttonEl.disabled = false;
      }, 1200);
    }
  } catch {
    // Fallback neu trinh duyet chan clipboard API trong moi truong khong an toan
    window.prompt("Sao chép thủ công giá trị bên dưới:", text);
  }
}

let cachedWallets = [];
let switchTabFn = () => {};
let verifyFromQuickActionFn = async () => {};

function getWalletLabel(address) {
  if (!address) return "";
  const lower = address.toLowerCase();
  const match = cachedWallets.find((w) => w.address.toLowerCase() === lower);
  return match ? match.label : "";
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
  $("btn-copy-connected").classList.toggle("hidden", !state.connectedAddress);
  $("admin-owner-address").textContent = state.ownerAddress || "—";
  $("btn-copy-owner").classList.toggle("hidden", !state.ownerAddress);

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

function populateLocalAccounts(wallets = cachedWallets) {
  const state = client.getState();
  const select = $("local-account-select");
  select.innerHTML = "";

  const sourceList =
    Array.isArray(wallets) && wallets.length
      ? wallets.filter((w) => w.isLocalDemo)
      : state.demoAccounts.map((a) => ({
          address: a.address,
          label: a.label,
          isOwner: state.ownerAddress && a.address.toLowerCase() === state.ownerAddress.toLowerCase(),
          isIssuer: false,
        }));

  if (!sourceList.length) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "Không tìm thấy danh sách ví demo";
    select.appendChild(opt);
    return;
  }

  for (const acc of sourceList) {
    const opt = document.createElement("option");
    opt.value = acc.address;
    const roleTag = acc.isOwner ? "Admin" : acc.isIssuer ? "Issuer" : "Không quyền";
    opt.textContent = `${acc.label} (${shortHex(acc.address, 4, 4)}) [${roleTag}]`;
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
    manage: $("panel-manage"),
    admin: $("panel-admin"),
  };

  function activateTab(target, focusBtn = false) {
    for (const b of buttons) {
      const isActive = b.dataset.tab === target;
      b.classList.toggle("active", isActive);
      b.setAttribute("aria-selected", String(isActive));
      b.tabIndex = isActive ? 0 : -1;
      if (isActive && focusBtn) {
        b.focus();
      }
    }
    for (const [key, panel] of Object.entries(panels)) {
      panel.classList.toggle("hidden", key !== target);
    }
  }

  switchTabFn = (target) => activateTab(target, false);

  buttons.forEach((btn, idx) => {
    btn.tabIndex = btn.classList.contains("active") ? 0 : -1;
    btn.addEventListener("click", () => activateTab(btn.dataset.tab, false));
    btn.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        const next = buttons[(idx + 1) % buttons.length];
        activateTab(next.dataset.tab, true);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        const prev = buttons[(idx - 1 + buttons.length) % buttons.length];
        activateTab(prev.dataset.tab, true);
      }
    });
  });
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

  const fileRow = fileName ? `<dt>Tệp PDF kiểm tra</dt><dd>${escapeHtml(fileName)}</dd>` : "";
  const issuerLabel = getWalletLabel(record.issuer);
  const revokerLabel = getWalletLabel(record.revokedBy);

  const issuerRows =
    record.status !== "NOT_FOUND"
      ? `
        <dt>Ví cấp (Issuer)</dt><dd>${escapeHtml(record.issuer)}${issuerLabel ? ` (${escapeHtml(issuerLabel)})` : ""}</dd>
        <dt>Thời điểm cấp</dt><dd>${escapeHtml(formatTimestamp(record.issuedAt))}</dd>
      `
      : "";
  const revokeRows =
    record.status === "REVOKED"
      ? `
        <dt>Ví thu hồi</dt><dd>${escapeHtml(record.revokedBy)}${revokerLabel ? ` (${escapeHtml(revokerLabel)})` : ""}</dd>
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

  verifyFromQuickActionFn = async (docHash) => {
    switchTabFn("verify");
    await runVerify(docHash);
    $("verify-result").scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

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

let refreshDiplomasListFn = async () => {};
let refreshAdminWalletsFn = async () => {};

function setupManageTab() {
  const fileInput = $("manage-file-input");
  const fileMeta = $("manage-file-meta");
  const hashInput = $("manage-hash-input");
  const liveBox = $("manage-live-status");
  const errorBox = $("manage-error");
  const resultBox = $("manage-result");
  const checkBtn = $("btn-manage-check");
  const issueBtn = $("btn-issue-submit");
  const revokeBtn = $("btn-revoke-submit");
  const tableBody = $("diplomas-table-body");
  const countBadge = $("diploma-count-badge");

  function setBusy(busy) {
    checkBtn.disabled = busy;
    issueBtn.disabled = busy;
    revokeBtn.disabled = busy;
  }

  async function inspectHashStatus(rawHash) {
    const check = validateDocHash(rawHash);
    if (!check.ok) {
      liveBox.classList.add("hidden");
      return null;
    }
    hashInput.value = check.normalized;
    try {
      const rec = await client.verify(check.normalized);
      liveBox.classList.remove("hidden", "live-status-valid", "live-status-revoked", "live-status-unissued");

      if (rec.status === "VALID") {
        liveBox.classList.add("live-status-valid");
        liveBox.innerHTML = `
          <div><span class="status-badge badge-valid">VALID</span> Đang hợp lệ trên chuỗi (ví cấp: <code>${escapeHtml(shortHex(rec.issuer, 6, 4))}</code> • ${escapeHtml(formatTimestamp(rec.issuedAt))})</div>
          <span class="muted">Có thể bấm <strong>Thu hồi văn bằng</strong></span>
        `;
      } else if (rec.status === "REVOKED") {
        liveBox.classList.add("live-status-revoked");
        liveBox.innerHTML = `
          <div><span class="status-badge badge-revoked">REVOKED</span> Đã bị thu hồi (${escapeHtml(formatTimestamp(rec.revokedAt))})</div>
          <span class="muted">Không thể cấp lại hoặc thu hồi tiếp</span>
        `;
      } else {
        liveBox.classList.add("live-status-unissued");
        liveBox.innerHTML = `
          <div><span class="status-badge badge-not-found">NOT_FOUND</span> Chưa ghi nhận trên chuỗi</div>
          <span class="muted">Sẵn sàng bấm <strong>Cấp văn bằng (VALID)</strong></span>
        `;
      }
      return check.normalized;
    } catch {
      liveBox.classList.add("hidden");
      return check.normalized;
    }
  }

  async function renderDiplomasTable() {
    const state = client.getState();
    if (!state.contractDeployed) {
      countBadge.textContent = "0";
      tableBody.innerHTML = `<tr><td colspan="4" class="empty-cell">Chưa kết nối tới hợp đồng DiplomaRegistry.</td></tr>`;
      return;
    }

    try {
      const list = await client.listDiplomas();
      countBadge.textContent = String(list.length);

      if (!list.length) {
        tableBody.innerHTML = `<tr><td colspan="4" class="empty-cell">Chưa có văn bằng nào được cấp trên chuỗi.</td></tr>`;
        return;
      }

      tableBody.innerHTML = list
        .map((item) => {
          const isValid = item.status === "VALID";
          const badge = isValid
            ? `<span class="status-badge badge-valid">VALID</span>`
            : `<span class="status-badge badge-revoked">REVOKED</span>`;
          const issuerLabel = getWalletLabel(item.issuer);
          const timeInfo = isValid
            ? `Cấp: ${escapeHtml(formatTimestamp(item.issuedAt))}`
            : `Cấp: ${escapeHtml(formatTimestamp(item.issuedAt))} • Thu hồi: ${escapeHtml(formatTimestamp(item.revokedAt))}`;
          const revokeActionBtn = isValid
            ? `<button type="button" class="btn btn-danger btn-sm" data-action="quick-revoke" data-hash="${escapeHtml(item.docHash)}">Thu hồi</button>`
            : "";

          return `
            <tr>
              <td>
                <div class="addr-cell">
                  <code title="${escapeHtml(item.docHash)}">${escapeHtml(shortHex(item.docHash, 8, 6))}</code>
                  <button type="button" class="btn btn-ghost btn-xs" data-action="copy" data-value="${escapeHtml(item.docHash)}">Copy</button>
                </div>
              </td>
              <td>${badge}</td>
              <td>
                <div class="wallet-name">${escapeHtml(issuerLabel || shortHex(item.issuer, 6, 4))}</div>
                <div class="wallet-desc">${timeInfo}</div>
              </td>
              <td>
                <div class="row-actions">
                  ${revokeActionBtn}
                  <button type="button" class="btn btn-secondary btn-sm" data-action="quick-verify" data-hash="${escapeHtml(item.docHash)}">Xác thực</button>
                </div>
              </td>
            </tr>
          `;
        })
        .join("");
    } catch (err) {
      tableBody.innerHTML = `<tr><td colspan="4" class="empty-cell">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  refreshDiplomasListFn = renderDiplomasTable;

  fileInput.addEventListener("change", async () => {
    setAlert(errorBox, "", false);
    setAlert(resultBox, "", false);
    const file = fileInput.files && fileInput.files[0];
    const res = await processPdfFile(file);
    if (!res.ok) {
      hashInput.value = "";
      liveBox.classList.add("hidden");
      fileMeta.textContent = "Tệp không hợp lệ";
      setAlert(errorBox, res.error, true);
      return;
    }
    fileMeta.textContent = `${res.name} (${formatBytes(res.size)}) — đã băm SHA-256 cục bộ`;
    hashInput.value = res.hash;
    await inspectHashStatus(res.hash);
  });

  hashInput.addEventListener("input", () => {
    if (/^0x[0-9a-fA-F]{64}$/.test(hashInput.value.trim())) {
      inspectHashStatus(hashInput.value);
    } else {
      liveBox.classList.add("hidden");
    }
  });

  checkBtn.addEventListener("click", async () => {
    setAlert(errorBox, "", false);
    setAlert(resultBox, "", false);
    const check = validateDocHash(hashInput.value);
    if (!check.ok) {
      liveBox.classList.add("hidden");
      setAlert(errorBox, check.error, true);
      return;
    }
    await inspectHashStatus(check.normalized);
  });

  $("manage-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    await checkBtn.click();
  });

  async function executeTx(action, targetHash) {
    setAlert(errorBox, "", false);
    setAlert(resultBox, "", false);

    const check = validateDocHash(targetHash);
    if (!check.ok) {
      setAlert(errorBox, "Vui lòng chọn tệp PDF hợp lệ hoặc nhập đúng mã băm SHA-256.", true);
      return;
    }

    setBusy(true);
    try {
      const receipt =
        action === "issue"
          ? await client.issue(check.normalized)
          : await client.revoke(check.normalized);
      setAlert(
        resultBox,
        action === "issue"
          ? `Cấp văn bằng thành công (trạng thái VALID). Mã băm: ${check.normalized} | TxHash: ${receipt.txHash}`
          : `Đã thu hồi văn bằng (chuyển sang REVOKED). Mã băm: ${check.normalized} | TxHash: ${receipt.txHash}`,
        true
      );
      renderStatusBar();
      await inspectHashStatus(check.normalized);
      await renderDiplomasTable();
    } catch (err) {
      setAlert(errorBox, err.message, true);
    } finally {
      setBusy(false);
    }
  }

  issueBtn.addEventListener("click", () => executeTx("issue", hashInput.value));
  revokeBtn.addEventListener("click", () => executeTx("revoke", hashInput.value));
  $("btn-refresh-diplomas").addEventListener("click", () => renderDiplomasTable());

  tableBody.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === "copy") {
      await copyTextWithFeedback(btn.dataset.value, btn);
    } else if (action === "quick-verify") {
      await verifyFromQuickActionFn(btn.dataset.hash);
    } else if (action === "quick-revoke") {
      hashInput.value = btn.dataset.hash;
      await executeTx("revoke", btn.dataset.hash);
    }
  });
}

function setupAdminTab() {
  const addrInput = $("admin-issuer-input");
  const errorBox = $("admin-error");
  const resultBox = $("admin-result");
  const walletsBody = $("wallets-table-body");
  const manualButtons = [$("btn-check-issuer"), $("btn-add-issuer"), $("btn-remove-issuer")];

  function setAdminBusy(busy) {
    for (const btn of manualButtons) {
      btn.disabled = busy;
    }
    for (const btn of walletsBody.querySelectorAll("button[data-action]")) {
      if (btn.dataset.action !== "copy") {
        btn.disabled = busy;
      }
    }
  }

  async function renderWalletsTable() {
    try {
      const wallets = await client.listWalletsWithStatus();
      cachedWallets = wallets;
      populateLocalAccounts(wallets);

      if (!wallets.length) {
        walletsBody.innerHTML = `<tr><td colspan="4" class="empty-cell">Chưa có danh sách ví.</td></tr>`;
        return;
      }

      const mode = client.getState().mode;
      walletsBody.innerHTML = wallets
        .map((w) => {
          const roleBadge = w.isOwner
            ? `<span class="role-badge role-owner">Admin &amp; Issuer</span>`
            : w.isIssuer
              ? `<span class="role-badge role-issuer">Issuer (Đã ủy quyền)</span>`
              : `<span class="role-badge role-unauth">Chưa có quyền</span>`;

          const currentTag = w.isCurrent
            ? `<span class="role-badge role-neutral">Đang chọn</span>`
            : "";

          const permBtn = w.isOwner
            ? ""
            : w.isIssuer
              ? `<button type="button" class="btn btn-danger btn-sm" data-action="remove-issuer" data-address="${escapeHtml(w.address)}">Gỡ quyền</button>`
              : `<button type="button" class="btn btn-primary btn-sm" data-action="add-issuer" data-address="${escapeHtml(w.address)}">Cấp quyền</button>`;

          const switchBtn =
            mode === "hardhat-local" && w.isLocalDemo && !w.isCurrent
              ? `<button type="button" class="btn btn-secondary btn-sm" data-action="use-wallet" data-address="${escapeHtml(w.address)}">Dùng ví này</button>`
              : "";

          return `
            <tr>
              <td>
                <div class="wallet-name">${escapeHtml(w.label)} ${currentTag}</div>
                ${w.description ? `<div class="wallet-desc">${escapeHtml(w.description)}</div>` : ""}
              </td>
              <td>
                <div class="addr-cell">
                  <code title="${escapeHtml(w.address)}">${escapeHtml(shortHex(w.address, 6, 4))}</code>
                  <button type="button" class="btn btn-ghost btn-xs" data-action="copy" data-value="${escapeHtml(w.address)}">Copy</button>
                </div>
              </td>
              <td>${roleBadge}</td>
              <td>
                <div class="row-actions">
                  ${permBtn}
                  ${switchBtn}
                  ${!permBtn && !switchBtn ? '<span class="muted">Mặc định</span>' : ""}
                </div>
              </td>
            </tr>
          `;
        })
        .join("");
    } catch (err) {
      walletsBody.innerHTML = `<tr><td colspan="4" class="empty-cell">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  refreshAdminWalletsFn = renderWalletsTable;

  async function runAdminAction(action, targetAddress) {
    setAlert(errorBox, "", false);
    setAlert(resultBox, "", false);

    const check = validateAddress(targetAddress, ethers.isAddress);
    if (!check.ok) {
      setAlert(errorBox, check.error, true);
      return;
    }

    setAdminBusy(true);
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
        await renderWalletsTable();
      } else if (action === "remove") {
        const receipt = await client.removeIssuer(check.normalized);
        setAlert(
          resultBox,
          `Đã gỡ quyền Issuer của ví ${check.normalized}. TxHash: ${receipt.txHash}`,
          true
        );
        renderStatusBar();
        await renderWalletsTable();
      }
    } catch (err) {
      setAlert(errorBox, err.message, true);
    } finally {
      setAdminBusy(false);
    }
  }

  walletsBody.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === "copy") {
      await copyTextWithFeedback(btn.dataset.value, btn);
    } else if (action === "add-issuer") {
      await runAdminAction("add", btn.dataset.address);
    } else if (action === "remove-issuer") {
      await runAdminAction("remove", btn.dataset.address);
    } else if (action === "use-wallet") {
      setAlert(errorBox, "", false);
      setAlert(resultBox, "", false);
      try {
        await client.connectLocalAccount(btn.dataset.address);
        renderStatusBar();
        await renderWalletsTable();
        setAlert(resultBox, `Đã chuyển sang ví: ${btn.dataset.address}`, true);
      } catch (err) {
        setAlert(errorBox, err.message, true);
      }
    }
  });

  $("btn-refresh-wallets").addEventListener("click", () => renderWalletsTable());

  $("admin-form").addEventListener("submit", (e) => {
    e.preventDefault();
    runAdminAction("check", addrInput.value);
  });
  $("btn-check-issuer").addEventListener("click", () => runAdminAction("check", addrInput.value));
  $("btn-add-issuer").addEventListener("click", () => runAdminAction("add", addrInput.value));
  $("btn-remove-issuer").addEventListener("click", () => runAdminAction("remove", addrInput.value));
}

function setupWalletControls() {
  const modeSelect = $("wallet-mode-select");
  const localSelect = $("local-account-select");
  const mmBtn = $("btn-connect-metamask");

  $("btn-copy-contract").addEventListener("click", () =>
    copyTextWithFeedback(client.getState().contractAddress, $("btn-copy-contract"))
  );
  $("btn-copy-connected").addEventListener("click", () =>
    copyTextWithFeedback(client.getState().connectedAddress, $("btn-copy-connected"))
  );
  $("btn-copy-owner").addEventListener("click", () =>
    copyTextWithFeedback(client.getState().ownerAddress, $("btn-copy-owner"))
  );

  modeSelect.addEventListener("change", async () => {
    const mode = modeSelect.value;
    const isMetaMask = mode === "metamask";
    localSelect.classList.toggle("hidden", isMetaMask);
    mmBtn.classList.toggle("hidden", !isMetaMask);

    if (isMetaMask) {
      client.disconnectWallet("metamask");
      renderStatusBar();
      await refreshAdminWalletsFn();
      return;
    }

    if (localSelect.value) {
      try {
        await client.connectLocalAccount(localSelect.value);
        renderStatusBar();
        await refreshAdminWalletsFn();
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
      await refreshAdminWalletsFn();
    } catch (err) {
      setAlert($("global-banner"), err.message, true);
    }
  });

  mmBtn.addEventListener("click", async () => {
    try {
      await client.connectMetaMask();
      renderStatusBar();
      await refreshAdminWalletsFn();
    } catch (err) {
      setAlert($("global-banner"), err.message, true);
    }
  });
}

async function bootstrap() {
  setupTabs();
  setupWalletControls();
  setupVerifyTab();
  setupManageTab();
  setupAdminTab();

  try {
    await client.init();
    renderStatusBar();
    await refreshAdminWalletsFn();
    await refreshDiplomasListFn();
  } catch (err) {
    setAlert($("global-banner"), err.message, true);
  }
}

bootstrap();
