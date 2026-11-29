/**
 * @author Trương Công Quảng Đại
 * @file src/web/js/contract.js
 * @description Tang tuong tac hop dong DiplomaRegistry qua ethers.js v6.
 *              Ho tro 2 che do vi: Hardhat Local Demo (khong private key) va MetaMask,
 *              dong thoi ho tro verify read-only (0 gas) va giai ma Custom Error tieng Viet.
 */

export const STATUS_LABELS = Object.freeze({
  0: "NOT_FOUND",
  1: "VALID",
  2: "REVOKED",
});

const CUSTOM_ERROR_MESSAGES = {
  UnauthorizedOwner: "Từ chối truy cập: ví hiện tại không phải Admin (Owner) của hợp đồng.",
  UnauthorizedIssuer: "Từ chối truy cập: ví hiện tại không có quyền cấp hoặc thu hồi văn bằng.",
  InvalidHash: "Mã băm SHA-256 không hợp lệ (không được là mã toàn số 0).",
  InvalidAddress: "Địa chỉ ví không hợp lệ (không được là địa chỉ 0x0).",
  AlreadyIssued: "Văn bằng với mã băm SHA-256 này đã từng được ghi nhận trên chuỗi (không thể cấp trùng).",
  DiplomaNotFound: "Không tìm thấy mã băm văn bằng này trên chuỗi để thu hồi.",
  AlreadyRevoked: "Văn bằng này đã ở trạng thái REVOKED (đã thu hồi trước đó).",
  IssuerAlreadyAuthorized: "Địa chỉ ví này đã nằm trong danh sách được ủy quyền cấp bằng.",
  IssuerNotAuthorized: "Địa chỉ ví này hiện không có trong danh sách được ủy quyền.",
  CannotRemoveOwner: "Không thể tự thu hồi quyền của ví Admin (Owner) triển khai hợp đồng.",
};

function extractErrorData(error) {
  if (!error || typeof error !== "object") return null;
  const candidates = [
    error.data,
    error.info && error.info.error && error.info.error.data,
    error.error && error.error.data,
    error.cause && error.cause.data,
  ];
  for (const item of candidates) {
    if (typeof item === "string" && item.startsWith("0x") && item.length >= 10) {
      return item;
    }
  }
  return null;
}

/**
 * Giai ma loi tu ethers.js / Smart Contract Custom Error sang thong bao tieng Viet ro rang.
 * @param {unknown} error
 * @param {import("ethers").Interface | null} [contractInterface]
 * @returns {{ code: string, message: string }}
 */
export function decodeContractError(error, contractInterface = null) {
  const rawMessage = String((error && (error.shortMessage || error.message)) || error || "");

  if (error && (error.code === "ACTION_REJECTED" || error.code === 4001)) {
    return {
      code: "USER_REJECTED",
      message: "Bạn đã hủy xác nhận giao dịch trên ví.",
    };
  }

  if (error && error.code === "WRONG_NETWORK") {
    return {
      code: "WRONG_NETWORK",
      message: rawMessage,
    };
  }

  const hexData = extractErrorData(error);
  if (hexData && contractInterface) {
    try {
      const parsed = contractInterface.parseError(hexData);
      if (parsed && parsed.name) {
        return {
          code: parsed.name,
          message:
            CUSTOM_ERROR_MESSAGES[parsed.name] ||
            `Hợp đồng từ chối giao dịch (${parsed.name}).`,
        };
      }
    } catch {
      // Fallback xu ly theo chuoi thong diep ben duoi
    }
  }

  for (const [errorName, viMessage] of Object.entries(CUSTOM_ERROR_MESSAGES)) {
    if (rawMessage.includes(errorName)) {
      return { code: errorName, message: viMessage };
    }
  }

  if (
    /ECONNREFUSED|Failed to fetch|NetworkError|could not detect network|NETWORK_ERROR/i.test(rawMessage)
  ) {
    return {
      code: "NETWORK_OFFLINE",
      message:
        "Không thể kết nối tới mạng Hardhat Local (http://127.0.0.1:8545). Hãy chạy `npm run node` và `npm run deploy:local` trước.",
    };
  }

  if (/BAD_DATA|value="0x"|contract not deployed/i.test(rawMessage)) {
    return {
      code: "CONTRACT_NOT_DEPLOYED",
      message:
        "Không tìm thấy hợp đồng DiplomaRegistry tại địa chỉ cấu hình. Hãy chạy lại `npm run deploy:local` rồi tải lại trang.",
    };
  }

  return {
    code: "UNKNOWN_ERROR",
    message: rawMessage || "Đã xảy ra lỗi không xác định khi tương tác với hợp đồng.",
  };
}

/**
 * Khoi tao client tuong tac hop dong DiplomaRegistry cho giao dien web.
 */
export function createDiplomaClient({
  ethersLib,
  deploymentUrl = "./config/deployment.json",
  demoAccountsUrl = "/data/demo_keys/demo-accounts.json",
  rpcUrl = "http://127.0.0.1:8545",
}) {
  let deployment = null;
  let demoAccounts = [];
  let contractInterface = null;
  let readProvider = null;
  let readContract = null;
  let signer = null;
  let writeContract = null;

  const state = {
    initialized: false,
    nodeOnline: false,
    contractDeployed: false,
    mode: "hardhat-local", // "hardhat-local" | "metamask"
    networkName: "",
    chainId: null,
    contractAddress: "",
    ownerAddress: "",
    connectedAddress: "",
    isOwner: false,
    isIssuer: false,
    diagnosticError: "",
  };

  function getState() {
    return { ...state, demoAccounts: [...demoAccounts] };
  }

  async function refreshAccountPermissions(address) {
    state.connectedAddress = address || "";
    if (!address || !readContract || !state.contractDeployed) {
      state.isOwner = false;
      state.isIssuer = false;
      return;
    }
    state.isOwner =
      Boolean(state.ownerAddress) &&
      address.toLowerCase() === state.ownerAddress.toLowerCase();
    state.isIssuer = Boolean(await readContract.isIssuer(address));
  }

  async function init() {
    const depRes = await fetch(deploymentUrl, { cache: "no-store" });
    if (!depRes.ok) {
      throw new Error("Chưa có tệp cấu hình triển khai (deployment.json). Hãy chạy `npm run deploy:local`.");
    }
    deployment = await depRes.json();
    contractInterface = new ethersLib.Interface(deployment.abi);

    state.contractAddress = deployment.contractAddress;
    state.chainId = deployment.chainId;
    state.networkName = deployment.networkName || "localhost";
    state.ownerAddress = deployment.ownerAddress || "";

    try {
      const accRes = await fetch(demoAccountsUrl, { cache: "no-store" });
      if (accRes.ok) {
        const accJson = await accRes.json();
        demoAccounts = Array.isArray(accJson.accounts) ? accJson.accounts : [];
      }
    } catch {
      demoAccounts = [];
    }

    readProvider = new ethersLib.JsonRpcProvider(rpcUrl);

    try {
      const code = await readProvider.getCode(deployment.contractAddress);
      state.nodeOnline = true;
      state.contractDeployed = Boolean(code && code !== "0x");
      if (!state.contractDeployed) {
        state.diagnosticError =
          "Mạng Hardhat Local đang chạy nhưng chưa triển khai hợp đồng tại địa chỉ này. Hãy chạy `npm run deploy:local`.";
      } else {
        readContract = new ethersLib.Contract(deployment.contractAddress, deployment.abi, readProvider);
        state.ownerAddress = await readContract.owner();
        state.diagnosticError = "";
        if (demoAccounts.length > 0) {
          await connectLocalAccount(demoAccounts[0].address);
        }
      }
    } catch (err) {
      state.nodeOnline = false;
      state.contractDeployed = false;
      state.diagnosticError = decodeContractError(err, contractInterface).message;
    }

    state.initialized = true;
    return getState();
  }

  async function connectLocalAccount(address) {
    if (!deployment || !readProvider) {
      throw new Error("Client chưa được khởi tạo.");
    }
    if (!state.nodeOnline || !state.contractDeployed) {
      throw new Error(
        state.diagnosticError || "Mạng Hardhat Local chưa sẵn sàng. Hãy chạy `npm run node` và `npm run deploy:local`."
      );
    }

    state.mode = "hardhat-local";
    signer = await readProvider.getSigner(address);
    const activeAddress = await signer.getAddress();
    writeContract = new ethersLib.Contract(deployment.contractAddress, deployment.abi, signer);
    await refreshAccountPermissions(activeAddress);
    return getState();
  }

  async function connectMetaMask() {
    if (!deployment) {
      throw new Error("Client chưa được khởi tạo.");
    }
    if (!globalThis.window || !globalThis.window.ethereum) {
      throw new Error("Không phát hiện tiện ích MetaMask trên trình duyệt.");
    }

    const browserProvider = new ethersLib.BrowserProvider(globalThis.window.ethereum);
    await browserProvider.send("eth_requestAccounts", []);
    const net = await browserProvider.getNetwork();
    if (Number(net.chainId) !== Number(deployment.chainId)) {
      const err = new Error(
        `Sai mạng ví MetaMask: đang ở chainId ${net.chainId}, cần chuyển sang ${deployment.networkName} (chainId ${deployment.chainId}).`
      );
      err.code = "WRONG_NETWORK";
      throw err;
    }

    state.mode = "metamask";
    signer = await browserProvider.getSigner();
    const activeAddress = await signer.getAddress();
    readContract = new ethersLib.Contract(deployment.contractAddress, deployment.abi, browserProvider);
    writeContract = new ethersLib.Contract(deployment.contractAddress, deployment.abi, signer);

    const code = await browserProvider.getCode(deployment.contractAddress);
    state.nodeOnline = true;
    state.contractDeployed = Boolean(code && code !== "0x");
    if (!state.contractDeployed) {
      throw new Error("Chưa tìm thấy hợp đồng tại địa chỉ cấu hình trên mạng MetaMask đang chọn.");
    }
    state.ownerAddress = await readContract.owner();
    state.diagnosticError = "";
    await refreshAccountPermissions(activeAddress);
    return getState();
  }

  function disconnectWallet(nextMode = "metamask") {
    state.mode = nextMode;
    signer = null;
    writeContract = null;
    state.connectedAddress = "";
    state.isOwner = false;
    state.isIssuer = false;
    return getState();
  }

  function ensureReadContract() {
    if (!readContract || !state.contractDeployed) {
      throw new Error(
        state.diagnosticError ||
          "Chưa kết nối được tới hợp đồng DiplomaRegistry. Hãy chạy `npm run node` và `npm run deploy:local`."
      );
    }
    return readContract;
  }

  function ensureWriteContract() {
    if (!writeContract || !signer || !state.contractDeployed) {
      throw new Error(
        state.diagnosticError || "Vui lòng kết nối ví (Hardhat Local hoặc MetaMask) trước khi gửi giao dịch."
      );
    }
    return writeContract;
  }

  async function verify(docHash) {
    try {
      const contract = ensureReadContract();
      const [statusRaw, issuer, issuedAt, revokedBy, revokedAt] = await contract.verify(docHash);
      const statusCode = Number(statusRaw);
      return {
        statusCode,
        status: STATUS_LABELS[statusCode] || "NOT_FOUND",
        issuer,
        issuedAt: Number(issuedAt),
        revokedBy,
        revokedAt: Number(revokedAt),
      };
    } catch (err) {
      const decoded = decodeContractError(err, contractInterface);
      const wrapped = new Error(decoded.message);
      wrapped.code = decoded.code;
      throw wrapped;
    }
  }

  async function sendWriteTx(methodName, arg) {
    try {
      const contract = ensureWriteContract();
      const tx = await contract[methodName](arg);
      const receipt = await tx.wait();
      await refreshAccountPermissions(state.connectedAddress);
      return {
        txHash: tx.hash,
        blockNumber: receipt ? receipt.blockNumber : null,
        gasUsed: receipt && receipt.gasUsed ? receipt.gasUsed.toString() : null,
      };
    } catch (err) {
      const decoded = decodeContractError(err, contractInterface);
      const wrapped = new Error(decoded.message);
      wrapped.code = decoded.code;
      throw wrapped;
    }
  }

  return {
    init,
    getState,
    connectLocalAccount,
    connectMetaMask,
    disconnectWallet,
    verify,
    issue: (docHash) => sendWriteTx("issue", docHash),
    revoke: (docHash) => sendWriteTx("revoke", docHash),
    addIssuer: (addr) => sendWriteTx("addIssuer", addr),
    removeIssuer: (addr) => sendWriteTx("removeIssuer", addr),
    isIssuer: async (addr) => {
      try {
        const contract = ensureReadContract();
        return Boolean(await contract.isIssuer(addr));
      } catch (err) {
        const decoded = decodeContractError(err, contractInterface);
        const wrapped = new Error(decoded.message);
        wrapped.code = decoded.code;
        throw wrapped;
      }
    },
  };
}
