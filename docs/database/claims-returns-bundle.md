# SQL tổng hợp ba bảng Claims / Returns

File chạy độc lập: [claims_returns_all_in_one.sql](../../scripts/sql/claims/claims_returns_all_in_one.sql).
Phạm vi đã kiểm tra là `claims`, `claim_evidence`, `returns`; tám bảng dự kiến
khác chưa nằm trong file này.

## Kết quả rà soát và bổ sung

| Bảng | Trigger trong bản tổng hợp | Vai trò |
| --- | --- | --- |
| `claims` | `trg_claims_state_guard` | Trạng thái khởi tạo/chuyển bước, identity, lịch sử kết thúc, `updated_at` |
| `claims` | `trg_claims_self_decision_guard` **mới** | Chặn tự duyệt/tự từ chối cả khi UPDATE trực tiếp |
| `claims` | `trg_claims_z_return_link` | Chỉ chuyển RETURNED qua Return CONFIRMED khớp actor và timestamp |
| `claim_evidence` | `trg_claim_evidence_guard` **mới** | Chỉ cho thêm/sửa/xóa khi PENDING; giữ nguyên ID, claim_id, created_at; khóa Claim khi ghi |
| `returns` | `trg_returns_state_guard` | Claim được duyệt, actor, thứ tự bàn giao, timestamp và lịch sử |
| `returns` | `trg_returns_sync_claim` | Tự đồng bộ Claim RETURNED khi xác nhận nhận đồ |

Trước đây, bằng chứng chỉ có FK và CHECK nội dung; có thể sửa/xóa sau khi đã ra
quyết định. Quy tắc đóng băng sau PENDING là chính sách nháp bổ sung trong lần
rà soát này, cần được nhóm xác nhận khi tích hợp. Trigger khóa dòng Claim để
việc ghi bằng chứng và duyệt cùng Claim được thực hiện tuần tự.

Sáu hàm nghiệp vụ có thể gọi bằng `SELECT * FROM schema.ten_ham(...)`:

| Hàm | Tham số | Kết quả |
| --- | --- | --- |
| `submit_claim` **mới** | found_post_id, claimant_id, private_content = NULL, file_path = NULL | Tạo PENDING Claim và bằng chứng trong cùng giao dịch; lỗi bằng chứng rollback cả Claim |
| `add_claim_evidence` **mới** | claim_id, actor_id, private_content = NULL, file_path = NULL | Thêm bằng chứng cho claimant, chỉ khi PENDING |
| `decide_claim` | claim_id, actor_id, decision, reason = NULL | Duyệt hoặc từ chối có lý do |
| `arrange_return` | claim_id, actor_id, location, scheduled_at = NULL | Tạo một phiên ARRANGED |
| `mark_handed_over` | return_id, actor_id | Ghi nhận HANDED_OVER |
| `confirm_return` | return_id, actor_id | CONFIRMED và tự đồng bộ Claim |

Có thêm **6 hàm trả kiểu trigger** để phục vụ 6 trigger trong bảng trên.
FK, CHECK và unique index vẫn xử lý dữ liệu mồ côi, nội dung rỗng, claim trùng,
duyệt nhiều người cho một Post và nhiều Return cho một Claim. Không cần thay
những constraint này bằng trigger.

## Cách chạy một file

1. Dùng PostgreSQL 17, mở Query Tool trong pgAdmin trên database thử nghiệm.
2. Mở file tổng hợp và chạy toàn bộ. Không cần chạy các file SQL khác trước.
3. Xem hai bảng kết quả test: **29 PASS** và **32 PASS**, tổng cộng **61 test**.
4. Cuối file có các câu gọi từng hàm, kiểm kê function/trigger/constraint/index,
   xem dữ liệu và truy vấn bất nhất (kỳ vọng không có dòng nào).

File tạo schema **`claims_returns_demo`**, khác với `claims_dev` đang có.
Schema này phải chưa tồn tại; chạy lại sẽ báo lỗi và giữ dữ liệu đã có. File
không tự DROP/TRUNCATE. Nếu lỗi trong transaction, chạy `ROLLBACK;` trước khi
thực hiện câu SQL tiếp theo.

Tạo bảng, hàm, trigger và seed dùng một transaction. Sau COMMIT sẽ có **14 Claim,
13 bằng chứng và 4 Return**. Các nhóm test và ví dụ dùng transaction riêng, kết
thúc bằng ROLLBACK nên không làm đổi bộ mẫu. `submit_claim`/`add_claim_evidence`
không có cơ chế chống gửi lặp; unique index chặn Claim đang mở bị trùng, còn hai
lần thêm bằng chứng có thể tạo hai dòng. Bốn hàm quyết định/bàn giao giữ hành vi
gọi lại đã mô tả trong [hướng dẫn Claims + Returns](claims-returns-testing.md).

Trong psql:

```powershell
psql -v ON_ERROR_STOP=1 -d findback -f scripts/sql/claims/claims_returns_all_in_one.sql
```

Muốn bổ sung vào **bản nháp hiện có** đã chạy 001 và 006, áp dụng riêng
`011_evidence_functions_up.sql` rồi chạy 008 và 012 để kiểm thử. 012 dành cho
schema nháp chưa gắn FK User/Post. Khi gỡ toàn bộ, thứ tự là **011 down → 006 down
→ 001 down**; các down có thể mất dữ liệu như mô tả ở đầu từng file.

Hai seed đã được điều chỉnh để bỏ qua bằng chứng có sẵn trước khi INSERT,
giúp chạy lại seed không chạm trigger của bằng chứng đã đóng băng. Seed chỉ
bổ sung dữ liệu thiếu; không dùng để reset trạng thái.

## Xác minh và tái tạo file

Đã chạy file tổng hợp trên PostgreSQL 17 trong schema kiểm thử ngẫu nhiên,
xác nhận 61 test SQL, số bảng/hàm/trigger, dữ liệu mẫu và seed chạy lại. Kiểm
thử hai kết nối xác nhận duyệt phải chờ transaction ghi bằng chứng; sau duyệt
không thể thêm bằng chứng. Các kiểm thử Returns cũ cũng xác nhận cạnh tranh
duyệt/hẹn/giao/nhận, backfill, rollback và upgrade/downgrade.

Tái tạo file sau khi chỉnh các script nguồn:

```powershell
python scripts/sql/claims/build_all_in_one.py
```

Chạy kiểm tra trong container pgAdmin local hiện có:

```powershell
docker cp scripts/sql/claims/. findback-pgadmin:/tmp/findback-claims-verify
docker exec -e PGHOST=postgres -e PGDATABASE=findback -e PGUSER=Hoan2308 findback-pgadmin /venv/bin/python3 /tmp/findback-claims-verify/verify_bundle.py
```

Verifier dùng credential local theo hướng dẫn hiện có, tạo schema ngẫu nhiên
và dọn schema đó khi xong; không cài bản tổng hợp lên `claims_dev`.

## Giới hạn tích hợp

ID User/Post vẫn là UUID giả, chưa gắn FK bên ngoài; chưa xác minh tin FOUND,
quyền chủ tin hoặc người dùng tự claim tin của mình. `p_actor_id` là giá trị
caller cung cấp, không phải cơ chế xác thực. Ứng dụng phải kiểm tra phiên đăng
nhập, quyền truy cập bằng chứng và file. Các hàm là SECURITY INVOKER; chưa cấp
quyền cho role ứng dụng. Bản này chưa xử lý CANCELLED/tranh chấp, đóng Post,
notifications hoặc audit log; không đại diện cho database tích hợp đầy đủ.
