<!--
  @author Trương Công Quảng Đại
  @file docs/HANDOFF.md
  @description Tai lieu ban giao file theo 5 thanh vien, huong dan day commit dung ten minh va bo cau hoi van dap DT28.
-->

# Hướng dẫn bàn giao mã nguồn, phân chia Commit & Ôn tập Vấn đáp — ĐT28

## 1. Bảng ranh giới tệp theo từng thành viên

Mỗi tệp mã nguồn và cấu hình đều đã gắn thẻ `@author` tương ứng. Khi đẩy lên repository Git chung của nhóm, mỗi thành viên phụ trách rà soát, tinh chỉnh (nếu cần) và **tự đẩy commit bằng tài khoản Git của mình** cho đúng nhóm tệp bên dưới:

| Thành viên | Vai trò chính | Các tệp & thư mục phụ trách | Gợi ý commit đứng tên cá nhân |
| :--- | :--- | :--- | :--- |
| **Trương Công Quảng Đại** | Repo nền & Code lõi | `.gitignore`, `.gitattributes`, `src/contracts/DiplomaRegistry.sol`, `src/scripts/deploy.js`, `src/scripts/serve-web.js`, `src/web/package.json`, `src/web/js/hasher.js`, `src/web/js/contract.js`, `tests/web-server.test.js`, `docs/HANDOFF.md` | `feat: init core DiplomaRegistry contract, deploy script, offline server and SHA-256 client` |
| **Nguyễn Văn Khôi** *(Nhóm trưởng)* | Điều phối, Cấu hình, README, Slide & Đóng gói | `package.json`, `config/hardhat.config.js`, `config/.env.example`, `hardhat.config.js`, `README.txt`, *(bổ sung `Slide.pdf` & đóng gói `NhomXX_DT28.zip`)* | `chore: finalize Hardhat config, scripts, and reproducible README` |
| **Phùng Đình Tuấn Kiệt** | Dữ liệu mẫu, Kiểm thử tự động & Minh chứng | `data/generate-sample-pdfs.js`, `data/pdfs/*.pdf`, `tests/DiplomaRegistry.test.js`, `tests/sample-data.test.js`, `src/scripts/generate-evidence.js`, `evidence/*` | `test: add synthetic PDF samples, 21 Hardhat test cases, and evidence logs` |
| **Nguyễn Văn Linh** | Giao diện Web, Validation, Ví demo & Video | `data/demo_keys/demo-accounts.json`, `src/web/index.html`, `src/web/css/styles.css`, `src/web/js/validation.js`, `src/web/js/ui.js`, `tests/web-modules.test.js`, *(bổ sung `video_demo.mp4`)* | `feat: implement web UI, PDF magic-byte validation, and demo accounts` |
| **Nguyễn Anh Tuấn** | Phân tích quyền riêng tư & Báo cáo chính | `docs/privacy-analysis.md`, *(biên tập `BaoCao.pdf` 9 mục, 10–20 trang)* | `docs: add on-chain/off-chain privacy analysis for DT28 report` |

### Quy trình khuyến nghị để từng thành viên tự commit sạch lịch sử Git
1. Đại đẩy khung repo nền + phần file của Đại lên nhánh `main` trước.
2. Lần lượt Khôi → Kiệt → Linh → Tuấn kéo repo về (`git pull`), đặt đúng tên/email Git cá nhân (`git config user.name`, `git config user.email`), mở đọc kỹ phần tệp của mình, chạy lại `npx hardhat test`, rồi tự `git add` và `git commit` phần việc của mình.
3. Sau khi đủ 5 người commit, Kiệt chạy `npm run generate:evidence` lần cuối để cập nhật `evidence/`, Linh quay `video_demo.mp4` theo đúng 5 kịch bản trong `evidence/demo-scenarios.log`, Khôi kiểm tra chéo và nén `NhomXX_DT28.zip`.

---

## 2. Giải thích nhanh luồng hệ thống (để cả nhóm nắm vững)

1. **Băm PDF phía trình duyệt (`src/web/js/hasher.js`):**
   - Người dùng chọn tệp PDF → `validation.js` kiểm tra đuôi `.pdf`, dung lượng (`0 < size <= 20 MB`) và **5 byte đầu `%PDF-`** (chống đổi đuôi tệp `.txt` giả mạo).
   - `hasher.js` dùng `crypto.subtle.digest("SHA-256", arrayBuffer)` tạo chuỗi `bytes32` (`0x` + 64 ký tự hex). **Tệp PDF gốc không bao giờ rời khỏi máy người dùng.**
2. **Hợp đồng thông minh (`src/contracts/DiplomaRegistry.sol`):**
   - `owner`: Ví nhà trường triển khai hợp đồng, tự động là `authorizedIssuer`.
   - `addIssuer` / `removeIssuer` (`onlyOwner`): Quản lý danh sách ví được phép cấp/thu hồi (ví dụ thêm ví Phòng Đào tạo; cấm tự gỡ `owner`).
   - `issue(bytes32 docHash)` (`onlyIssuer`): Ghi `Status.VALID`, `issuer`, `issuedAt`. Chặn `bytes32(0)` (`InvalidHash`) và chặn cấp trùng kể cả bằng đã thu hồi (`AlreadyIssued`).
   - `revoke(bytes32 docHash)` (`onlyIssuer`): Chuyển `VALID` → `REVOKED`, lưu `revokedBy`, `revokedAt` nhưng vẫn giữ nguyên `issuer` và `issuedAt` để truy vết.
   - `verify(bytes32 docHash)` (`view`, 0 gas): Trả về `(status, issuer, issuedAt, revokedBy, revokedAt)`.
3. **Kết nối ví không hard-code private key (`src/web/js/contract.js`):**
   - Chế độ **Hardhat Local Demo:** Dùng `ethers.JsonRpcProvider("http://127.0.0.1:8545")` + `provider.getSigner(address)` cho các tài khoản mở khóa sẵn của Hardhat node. Trong toàn bộ repo **không có bất kỳ private key nào**.
   - Chế độ **MetaMask:** Dùng `ethers.BrowserProvider(window.ethereum)`, kiểm tra đúng `chainId` trước khi cho phép ký giao dịch.
4. **Chạy offline (`src/scripts/serve-web.js`):**
   - Phục vụ trực tiếp `ethers.min.js` từ `node_modules/ethers/dist/ethers.min.js` tại `/vendor/ethers.min.js` nên phòng chấm không có Internet vẫn chạy bình thường.
   - Chặn toàn bộ tấn công path traversal (`../`, `%2e%2e`, `\`) bằng HTTP `403`.

---

## 3. Bộ 8 câu hỏi vấn đáp thường gặp & Cách trả lời

1. **Hỏi:** *Nhà tuyển dụng kiểm tra văn bằng là thật mà không cần hỏi trường cấp bằng bằng cách nào?*
   - **Đáp:** Nhà tuyển dụng chỉ cần mở trang Verify và kéo thả tệp PDF ứng viên gửi. Trình duyệt tự tính mã băm SHA-256 của tệp PDF và gọi hàm đọc `verify(docHash)` trên smart contract công khai. Nếu trả về `VALID` kèm địa chỉ ví chính thức của nhà trường thì văn bằng là thật và chưa bị chỉnh sửa.

2. **Hỏi:** *Nếu sinh viên dùng phần mềm sửa 1 ký tự (1 byte) trên tệp PDF văn bằng (ví dụ đổi xếp loại Khá thành Giỏi hoặc đổi số hiệu) thì hệ thống phát hiện ra sao?*
   - **Đáp:** Do **hiệu ứng tuyết lở (Avalanche Effect)** của hàm băm SHA-256, thay đổi đúng 1 byte làm đổi gần như toàn bộ 256 bit đầu ra (trong bộ mẫu `data/pdfs/`, sửa byte #709 từ `'1'` thành `'2'` làm đổi >60/64 ký tự hex). Khi đối chiếu lên smart contract, mã băm mới không tồn tại nên trả về `NOT_FOUND`.

3. **Hỏi:** *Tại sao không lưu luôn họ tên, MSSV hoặc file PDF lên blockchain?*
   - **Đáp:** Blockchain có tính **công khai và bất biến (không thể xóa)**. Lưu PII lên chuỗi gây lộ dữ liệu cá nhân vĩnh viễn và tốn chi phí gas cực lớn. Hệ thống chỉ ghi mã băm 32 byte (`bytes32`) + trạng thái + ví cấp + timestamp (calldata giao dịch `issue` chỉ đúng **36 byte**: 4 byte function selector + 32 byte hash — đã kiểm chứng bằng test case #20).

4. **Hỏi:** *Nếu kẻ tấn công tự tạo ví Ethereum rồi gọi hàm `issue()` để tự cấp bằng giả thì sao?*
   - **Đáp:** Hàm `issue()` và `revoke()` gắn modifier `onlyIssuer` kiểm tra `authorizedIssuers[msg.sender]`. Ví không nằm trong danh sách được `owner` ủy quyền sẽ bị EVM revert ngay lập tức với lỗi `UnauthorizedIssuer(msg.sender)` (kiểm chứng ở test #13, #17 và kịch bản #4).

5. **Hỏi:** *Tại sao sau khi thu hồi (`REVOKED`), hợp đồng không cho phép gọi `issue()` lại cho cùng mã băm đó?*
   - **Đáp:** Một tệp PDF văn bằng đã bị thu hồi không được phép "hồi sinh" bằng cùng mã băm cũ (tránh lạm dụng hoặc nhập nhằng lịch sử). Nếu trường cấp lại văn bằng mới, tệp PDF mới sẽ có ngày cấp/số hiệu mới nên tạo ra mã băm SHA-256 mới hoàn toàn (kiểm chứng ở test #11).

6. **Hỏi:** *Tại sao dùng kiểu `bytes32` thay vì `string` cho mã băm trong Solidity?*
   - **Đáp:** Đầu ra SHA-256 cố định đúng 256 bit = 32 byte, khớp khít 1 slot bộ nhớ EVM (`bytes32`), tiết kiệm gas hơn nhiều so với `string` (dynamic array) và tránh sai lệch chữ hoa/chữ thường khi so sánh chuỗi.

7. **Hỏi:** *Nếu giảng viên yêu cầu đổi 1 quy tắc trong hợp đồng rồi chạy lại test ngay tại chỗ thì làm thế nào?*
   - **Đáp:** Mở `src/contracts/DiplomaRegistry.sol`, chỉnh quy tắc theo yêu cầu (ví dụ thêm trường lý do thu hồi hoặc thay đổi điều kiện kiểm tra), cập nhật assertion tương ứng trong `tests/DiplomaRegistry.test.js`, sau đó chạy `npx hardhat test` (mất ~1–2 giây để tự biên dịch và kiểm chứng lại toàn bộ 34 ca test).

8. **Hỏi:** *Phía web kiểm tra những lỗi đầu vào nào trước khi gửi yêu cầu lên hợp đồng?*
   - **Đáp:** Trong `src/web/js/validation.js`: chặn tệp rỗng (0 byte), tệp quá 20 MB, tệp không có đuôi `.pdf`, tệp giả mạo đổi đuôi (kiểm tra 5 byte đầu `%PDF-`), mã hash sai chuẩn `0x + 64 hex` hoặc toàn số 0 (`0x00..00`), và địa chỉ ví sai định dạng Ethereum / `0x0`.
