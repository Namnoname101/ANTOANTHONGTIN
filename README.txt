================================================================================
ĐỀ TÀI ĐT28: HỢP ĐỒNG THÔNG MINH XÁC THỰC VĂN BẰNG
Môn học: An toàn thông tin (31221010)
@author Nguyễn Văn Khôi (Nhóm trưởng)
================================================================================

1. THÀNH VIÊN NHÓM & PHÂN CÔNG (~20% / NGƯỜI)
--------------------------------------------------------------------------------
- Trương Công Quảng Đại : Repo nền, Smart Contract (DiplomaRegistry.sol), deploy,
                          static server offline, luồng băm SHA-256 & tầng contract web.
- Nguyễn Văn Khôi       : Điều phối, cấu hình môi trường Hardhat (config/),
                          README.txt, Slide.pdf, đóng gói NhomXX_DT28.zip.
- Phùng Đình Tuấn Kiệt  : Bộ tệp PDF văn bằng mẫu (data/pdfs/), bộ kiểm thử tự động
                          npx hardhat test (>= 10 ca) và xuất minh chứng (evidence/).
- Nguyễn Văn Linh       : Tài khoản demo (data/demo_keys/), giao diện web & kiểm tra
                          lỗi đầu vào (validation.js, ui.js, styles.css, index.html),
                          quay dựng video_demo.mp4.
- Nguyễn Anh Tuấn       : Phân tích quyền riêng tư (docs/privacy-analysis.md) &
                          biên tập báo cáo chính BaoCao.pdf.

2. MÔI TRƯỜNG & PHIÊN BẢN ĐÃ KIỂM CHỨNG
--------------------------------------------------------------------------------
- Hệ điều hành : Windows 10 / 11 (chạy tương thích trên macOS / Linux)
- Node.js      : v24.11.1 (khuyến nghị Node.js >= 20 LTS)
- npm          : 11.17.0
- Hardhat      : 2.30.0 (cài cục bộ trong devDependencies)
- Solidity     : 0.8.24 (optimizer enabled, runs: 200)
- ethers.js    : v6.13.4 (được phục vụ cục bộ tại /vendor/ethers.min.js để chạy offline)

3. CẤU TRÚC THƯ MỤC
--------------------------------------------------------------------------------
- config/
  - hardhat.config.js     : Cấu hình mạng Hardhat local (chainId 31337) & Sepolia (.env)
  - .env.example          : Mẫu biến môi trường (không chứa khóa bí mật thật)
- src/
  - contracts/
    - DiplomaRegistry.sol : Hợp đồng thông minh lõi (chỉ lưu hash SHA-256 & trạng thái)
  - scripts/
    - deploy.js           : Triển khai hợp đồng & sinh src/web/config/deployment.json
    - serve-web.js        : Static HTTP server cục bộ (chạy 100% offline, chặn path traversal)
    - generate-evidence.js: Tự động xuất bộ minh chứng vào evidence/
  - web/                  : Giao diện Web xác thực / cấp / thu hồi / quản lý ví trường
- tests/
  - DiplomaRegistry.test.js : 21 ca kiểm thử hợp đồng (chuẩn, biên, lỗi, sai quyền, 1-byte, riêng tư)
  - sample-data.test.js     : Kiểm thử tính toàn vẹn bộ 4 tệp PDF mẫu & demo-accounts.json
  - web-server.test.js      : Kiểm thử định tuyến offline & chặn path traversal (HTTP 403)
  - web-modules.test.js     : Kiểm thử hasher.js (SHA-256), validation.js (%PDF-), contract.js
- data/
  - generate-sample-pdfs.js : Script tái lập 4 tệp PDF văn bằng giả lập (không PII thật)
  - pdfs/                   : van_bang_goc.pdf, van_bang_sua_1_byte.pdf,
                              van_bang_chua_cap.pdf, van_bang_bi_thu_hoi.pdf
  - demo_keys/
    - demo-accounts.json    : Danh sách địa chỉ công khai & vai trò Hardhat Local (0 private key)
- evidence/
  - pdf-hashes.json         : Bảng mã SHA-256 & chứng minh sửa 1 byte đổi hầu hết chuỗi hex
  - test-results.txt        : Toàn văn log chạy npx hardhat test
  - demo-scenarios.log      : Log thực nghiệm 5 kịch bản (Issue/Verify/Tamper/Unauthorized/Revoke)
- docs/
  - HANDOFF.md              : Bản đồ phân chia file-commit & bộ câu hỏi vấn đáp cho 5 thành viên
  - privacy-analysis.md     : Phân tích dữ liệu on-chain / off-chain phục vụ BaoCao.pdf

4. HƯỚNG DẪN TÁI HIỆN KẾT QUẢ (CHẠY CỤC BỘ — KHÔNG DÙNG TIỀN THẬT)
--------------------------------------------------------------------------------
Bước 1 — Cài đặt thư viện:
  npm install

Bước 2 — Sinh lại bộ 4 tệp PDF văn bằng mẫu (tùy chọn, đã có sẵn trong data/pdfs/):
  npm run generate:pdfs

Bước 3 — Biên dịch và chạy toàn bộ bộ kiểm thử tự động (34 ca test):
  npx hardhat test

Bước 4 — Xuất lại toàn bộ minh chứng vào thư mục evidence/:
  npm run generate:evidence

Bước 5 — Chạy demo giao diện Web trên Hardhat Local (mở 3 cửa sổ Terminal):
  - Terminal 1 (khởi chạy mạng blockchain Hardhat cục bộ tại http://127.0.0.1:8545):
      npm run node

  - Terminal 2 (triển khai hợp đồng lên mạng cục bộ & tự cấp quyền Phòng Đào tạo):
      npm run deploy:local

  - Terminal 3 (khởi chạy máy chủ web offline tại http://127.0.0.1:3000):
      npm run web

  Sau đó mở trình duyệt truy cập: http://127.0.0.1:3000
  (Có thể chọn nhanh 3 vai trò ví Hardhat Local Demo trên thanh trên cùng hoặc kết nối MetaMask.)

5. TÙY CHỌN TRIỂN KHAI TESTNET SEPOLIA
--------------------------------------------------------------------------------
1) Sao chép config/.env.example thành .env tại thư mục gốc (file .env đã bị .gitignore chặn).
2) Điền SEPOLIA_RPC_URL và DEPLOYER_PRIVATE_KEY của ví testnet (TUYỆT ĐỐI KHÔNG dùng ví tiền thật).
3) Chạy lệnh:
      npm run deploy:sepolia

6. QUY ĐỊNH AN TOÀN & BẢO MẬT ĐÃ TUÂN THỦ
--------------------------------------------------------------------------------
- Chỉ lưu bytes32 SHA-256, trạng thái (NOT_FOUND/VALID/REVOKED), địa chỉ ví và timestamp on-chain.
- Không lưu họ tên, MSSV/CCCD, điểm số hay nội dung tệp PDF gốc lên blockchain.
- Không hard-code khóa bí mật/mnemonic trong mã nguồn hay cấu hình.
- Toàn bộ tệp PDF mẫu sử dụng 100% dữ liệu giả lập (không dùng thông tin thật của ai).

7. KHAI BÁO MINH BẠCH SỬ DỤNG CÔNG CỤ AI
--------------------------------------------------------------------------------
- Công cụ hỗ trợ: Trợ lý lập trình AI (Antigravity / Gemini) được sử dụng trong quá trình
  gợi ý cấu trúc dự án, rà soát thiết kế hợp đồng Solidity, hỗ trợ sinh khung kiểm thử
  Hardhat, giao diện web và tài liệu kỹ thuật.
- Phạm vi kiểm chứng của nhóm: Cả 5 thành viên đã trực tiếp đọc hiểu, rà soát, chạy thử
  toàn bộ bộ test tự động (34/34 ca pass), kiểm thử thực tế trên trình duyệt, tự chỉnh sửa
  các tệp phụ trách và sẵn sàng giải trình / sửa tham số chạy lại khi vấn đáp cá nhân.
================================================================================
