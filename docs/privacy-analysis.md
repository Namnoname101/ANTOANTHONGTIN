<!--
  @author Nguyễn Anh Tuấn
  @file docs/privacy-analysis.md
  @description Phan tich quyen rieng tu (du lieu on-chain vs off-chain) phuc vu muc phan tich trong BaoCao.pdf (DT28).
-->

# Phân tích Quyền riêng tư & Dữ liệu On-chain / Off-chain — Đề tài ĐT28

## 1. Nguyên tắc thiết kế (Privacy-by-Design)

Blockchain công khai (như Ethereum testnet hoặc các mạng sổ cái phân tán) có hai đặc tính cốt lõi là **minh bạch toàn mạng** (ai cũng có thể đọc toàn bộ trạng thái và lịch sử giao dịch) và **bất biến** (dữ liệu đã ghi vào khối không thể xóa bỏ). Vì vậy, hệ thống xác thực văn bằng ĐT28 áp dụng nghiêm ngặt nguyên tắc **tối thiểu hóa dữ liệu trên chuỗi (On-chain Data Minimization)**:

- **Không bao giờ** lưu dữ liệu định danh cá nhân (PII) hay nội dung tệp PDF gốc lên blockchain.
- **Không bao giờ** tải tệp PDF gốc lên máy chủ trung gian; việc tính mã băm SHA-256 diễn ra hoàn toàn cục bộ trên trình duyệt của người dùng (Web Crypto API).
- **Chỉ lưu** cam kết mật mã (SHA-256 digest 32 byte) cùng trạng thái hiệu lực và thông tin định danh của **đơn vị cấp** (nhà trường — thực thể công khai).

---

## 2. Bảng phân loại dữ liệu On-chain và Off-chain

| Loại dữ liệu | Vị trí lưu trữ | Lý do kỹ thuật & pháp lý |
| :--- | :--- | :--- |
| **Họ và tên sinh viên** | Off-chain (trong tệp PDF người học giữ) | Là PII trực tiếp; đưa lên chuỗi gây lộ thông tin cá nhân vĩnh viễn và vi phạm nguyên tắc bảo vệ dữ liệu cá nhân. |
| **MSSV, CCCD/CMND, Ngày sinh** | Off-chain | Dữ liệu nhạy cảm cao, có nguy cơ bị thu thập tự động (scraping) để giả mạo danh tính nếu công khai trên blockchain. |
| **Điểm số, Xếp loại, Chuyên ngành** | Off-chain | Không cần thiết để xác minh tính toàn vẹn văn bằng; nhà tuyển dụng đọc trực tiếp trên bản PDF do ứng viên tự nguyện cung cấp. |
| **Toàn bộ tệp PDF văn bằng gốc** | Off-chain | Chứa toàn bộ PII + dung lượng lớn (hàng chục KB đến vài MB), chi phí gas lưu trữ trên EVM cực kỳ đắt đỏ và không thể thu hồi dữ liệu đã lộ. |
| **Mã băm SHA-256 (`bytes32`)** | **On-chain** (`DiplomaRegistry`) | Dài cố định 32 byte; đảm bảo tính một chiều (không thể suy ngược ra nội dung PDF hay tên sinh viên từ mã băm). |
| **Trạng thái (`NOT_FOUND` / `VALID` / `REVOKED`)** | **On-chain** | Cho phép nhà tuyển dụng biết văn bằng còn hiệu lực hay đã bị thu hồi mà không cần hỏi lại nhà trường. |
| **Địa chỉ ví cấp (`issuer`) & ví thu hồi (`revokedBy`)** | **On-chain** | Định danh công khai của cơ sở giáo dục / phòng đào tạo được ủy quyền, bảo đảm tính chống chối bỏ (non-repudiation). |
| **Mốc thời gian (`issuedAt`, `revokedAt`)** | **On-chain** (`uint64`) | Ghi nhận thời điểm cấp và thời điểm thu hồi theo `block.timestamp`, phục vụ kiểm toán (audit). |

---

## 3. Cơ sở mật mã học & Kiểm chứng thực nghiệm

### 3.1. Ba tính chất của SHA-256 bảo vệ cả tính toàn vẹn lẫn quyền riêng tư
1. **Tính một chiều (Pre-image Resistance):** Với một mã băm 256-bit công khai trên blockchain (ví dụ `0x14f3e9a2...cf2182`), không thể tính ngược lại nội dung tệp PDF hay bất kỳ thông tin cá nhân nào của người sở hữu văn bằng.
2. **Tính kháng va chạm (Collision Resistance):** Về mặt tính toán, không khả thi để tạo ra một tệp PDF giả mạo có nội dung khác (ví dụ sửa điểm số hoặc tên) nhưng lại có cùng mã băm SHA-256 với văn bằng thật.
3. **Hiệu ứng tuyết lở (Avalanche Effect):** Thay đổi chỉ 1 bit/1 byte trong tệp PDF gốc làm thay đổi trung bình ~50% số bit đầu ra, khiến mã băm khác hoàn toàn.
   - **Minh chứng thực nghiệm trong dự án (`evidence/pdf-hashes.json`):** Tệp `van_bang_goc.pdf` (994 byte) và `van_bang_sua_1_byte.pdf` (994 byte) chỉ khác đúng **1 byte** tại vị trí offset `#709` (`'1'` → `'2'`), nhưng mã băm SHA-256 thay đổi gần như toàn bộ 64 ký tự hex → hợp đồng trả về `NOT_FOUND`.

### 3.2. Kiểm chứng kích thước dữ liệu gửi lên chuỗi (Calldata Audit)
Trong bộ kiểm thử tự động (`tests/DiplomaRegistry.test.js`, test case #20), giao dịch gọi hàm `issue(bytes32 docHash)` được kiểm tra trực tiếp dữ liệu `tx.data`:
- Tổng chiều dài calldata đúng **36 byte** (`4 byte` function selector + `32 byte` mã băm SHA-256).
- Dữ liệu giao dịch hoàn toàn **không chứa** tên sinh viên (`NGUYEN VAN MAU`), mã số sinh viên (`SV000001`), hay header `%PDF-`.

---

## 4. Hạn chế còn tồn tại & Hướng mở rộng (Đưa vào mục Đánh giá trong Báo cáo)

- **Nguy cơ tấn công dò từ điển (Linkability / Pre-image guessing) nếu tệp đầu vào có entropy thấp:** Nếu một kẻ tấn công biết trước đúng mẫu PDF của nhà trường và chỉ thử vét cạn vài trường ngắn (họ tên + MSSV), họ có thể thử dựng lại tệp PDF và đối chiếu hash.
  - *Biện pháp giảm thiểu đã/có thể áp dụng:* Mỗi tệp PDF văn bằng luôn chứa siêu dữ liệu duy nhất (số hiệu văn bằng, dấu thời gian xuất PDF, chữ ký số PDF hoặc một giá trị **salt ngẫu nhiên 128/256-bit** sinh từ nguồn ngẫu nhiên mật mã an toàn nhúng vào metadata của PDF trước khi băm), khiến việc đoán lại tệp PDF trở nên bất khả thi.
- **Bảo vệ tệp gốc phía người dùng:** Vì hệ thống không lưu tệp PDF gốc trên blockchain, người học cần lưu giữ chính xác tệp PDF gốc (không in lại hay nén lại làm thay đổi byte của tệp), vì chỉ cần phần mềm tạo lại PDF khác đi 1 byte sẽ làm đổi mã băm SHA-256.
