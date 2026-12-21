# Claims + Returns: cấu trúc, hàm và hướng dẫn test

Đã mở rộng schema nháp `claims_dev` trong database `findback` với bảng `returns`.
User/Post thật và API chưa được triển khai. Quyền actor bên dưới là chính sách
MVP đề xuất cho SETUP-01, cần nhóm xác nhận khi tích hợp.

Bản tổng hợp mới có thêm hai hàm và trigger bảo vệ bằng chứng:
[SQL độc lập ba bảng và 61 test](claims-returns-bundle.md). Các phần bên dưới
mô tả bản nền 001 + 006; nếu áp dụng thêm 011, gỡ 011 down trước 006 down.

## Luồng và quan hệ

```mermaid
erDiagram
    CLAIMS ||--o{ CLAIM_EVIDENCE : contains
    CLAIMS ||--o| RETURNS : has
    RETURNS {
        uuid id PK
        uuid claim_id FK,UK
        varchar status
        text meeting_location
        timestamptz scheduled_at
        text notes
        uuid arranged_by "planned User FK"
        timestamptz arranged_at
        uuid handed_over_by "planned User FK"
        timestamptz handed_over_at
        uuid confirmed_by "planned User FK"
        timestamptz confirmed_at
        timestamptz created_at
        timestamptz updated_at
    }
```

| Thao tác | Return | Claim | Actor đề xuất |
| --- | --- | --- | --- |
| Duyệt Claim | Chưa có | PENDING → APPROVED | Người giữ đồ; xác minh qua Post khi tích hợp |
| Hẹn trả | Tạo ARRANGED | APPROVED | Cùng ID với claims.decided_by |
| Ghi nhận giao | ARRANGED → HANDED_OVER | APPROVED | Cùng ID với claims.decided_by |
| Xác nhận nhận | HANDED_OVER → CONFIRMED | Tự đổi APPROVED → RETURNED | Cùng ID với claims.claimant_id |

Không bỏ bước, không có luồng hủy/tranh chấp hoặc xóa lịch sử Returns trong
bản nháp này. `UNIQUE(claim_id)` cho tối đa một Return trên một Claim; unique
index của Claim cho tối đa một người nhận được duyệt/đã trả trên mỗi FOUND post.
Giả định một FOUND post = một món đồ. Khi nhiều tin cùng chỉ một món đồ, cần
`item_id` dùng chung thay vì tuyên bố đã chống trùng theo đồ vật thực tế.

## Các hàm gọi bằng SELECT

| Hàm | Tham số | Kết quả |
| --- | --- | --- |
| `decide_claim` | claim_id, actor_id, APPROVED/REJECTED, reason mặc định NULL | Một dòng Claim |
| `arrange_return` | claim_id, actor_id, location, scheduled_at mặc định NULL | Một dòng Return |
| `mark_handed_over` | return_id, actor_id | Một dòng Return |
| `confirm_return` | return_id, actor_id | Một dòng Return và tự đồng bộ Claim |

Dùng `SELECT * FROM claims_dev.ten_ham(...)`. Không dùng `(ten_ham()).*` vì
việc mở rộng composite có thể làm biểu thức được đánh giá nhiều lần.

Các hàm khóa Claim trước Return, tạo/cập nhật trong transaction của câu gọi.
Gọi lại cùng thao tác và payload trả dòng hiện có, không đổi timestamp hoặc
tạo thêm Return. Gọi lại arrange với địa điểm/lịch hẹn khác báo lỗi để tránh
âm thầm ghi đè lịch đã tạo. Cả lỗi ở bước đồng bộ Claim cũng rollback Return.

`p_actor_id` là ID do caller cung cấp, chưa được ràng buộc với danh tính đăng nhập.
Nhóm tích hợp phải lấy actor từ phiên xác thực và xác minh quyền với User/Post;
không nhận tùy ý ID từ client. Hiện `decide_claim` chỉ chặn người tự duyệt claim,
chưa thể xác minh người quyết định thực sự là chủ Post khi chưa có bảng Posts.
Các hàm là SECURITY INVOKER; chưa cấp quyền gọi/đọc bảng cho vai trò ứng dụng.

## Trigger và ràng buộc

| Thành phần | Vai trò |
| --- | --- |
| `trg_claims_state_guard` / `guard_claim_state` | Giữ quy tắc Claim đã có |
| `trg_returns_state_guard` / `guard_return_state` | Kiểm tra trạng thái, actor, ID, lịch sử bàn giao; tự cập nhật updated_at |
| `trg_claims_z_return_link` / `guard_claim_return_link` | Chặn UPDATE Claim RETURNED nếu chưa có Return CONFIRMED khớp actor/thời gian |
| `trg_returns_sync_claim` / `sync_confirmed_return` | Khi Return CONFIRMED, tự ghi Claim RETURNED cùng actor/thời gian |
| `uq_returns_claim` | Chặn phiên trả thứ hai trên cùng Claim |
| Các CHECK | Trạng thái, địa điểm không rỗng, metadata giao/nhận, thứ tự thời gian |

Trigger vẫn bảo vệ khi chạy DML trực tiếp trong pgAdmin. Với ứng dụng nên gọi
hàm để giữ thứ tự khóa nhất quán. Trộn DML trực tiếp giữ khóa Return trước với
luồng hàm giữ Claim trước có thể gây deadlock; PostgreSQL hủy một transaction,
caller phải retry transaction phù hợp. Không có kết quả xác nhận trùng.
Tham khảo [khóa dòng PostgreSQL](https://www.postgresql.org/docs/17/explicit-locking.html)
và [trigger](https://www.postgresql.org/docs/17/sql-createtrigger.html).

## Xem trong pgAdmin

Refresh `findback → Schemas → claims_dev → Tables` để thấy ba bảng.
View tổng hợp nằm trong `Views → claim_return_summary`.

```sql
SELECT * FROM claims_dev.claim_return_summary ORDER BY claim_id;
SELECT * FROM claims_dev.returns ORDER BY created_at;
SELECT * FROM claims_dev.claim_evidence ORDER BY id;
```

Sau seed lần đầu có 14 Claim, 13 bằng chứng và 4 Return. Một Return CONFIRMED
được nhập từ Claim c100...006 đã RETURNED trước khi có bảng Returns. `notes`
ghi rõ các mốc trung gian được suy ra; đó không phải bằng chứng audit về sự
kiện bàn giao thực tế. Migration giữ nguyên metadata của Claim cũ.

Mẫu mới có tiền tố `c2000000-0000-4000-8000-`:

| Đuôi ID | Claim | Return | Dùng thử |
| --- | --- | --- | --- |
| 000000000001 | PENDING | Chưa có | Cả luồng duyệt → hẹn → giao → nhận |
| 000000000002 | PENDING | Chưa có | Claim cạnh tranh cùng Post với 001 |
| 000000000003 | APPROVED | ARRANGED | Giao đồ, chặn xác nhận trước khi giao |
| 000000000004 | APPROVED | HANDED_OVER | Xác nhận và test hai kết nối |
| 000000000005 | RETURNED | CONFIRMED | Xác nhận lặp, chặn sửa/xóa |
| 000000000006 | REJECTED | Chưa có | Chặn tạo Return |

Actor giữ đồ mẫu: `b2000000-0000-4000-8000-000000000001`.
Claimant mẫu có cùng hậu tố Claim, nhưng tiền tố `a2000000`.
Đường dẫn ảnh là giả; không có file ảnh thật. Seed không reset những dòng bạn đã sửa.

## Test toàn bộ bằng một file SQL

1. Mở `scripts/sql/claims/008_test_all.sql` trong IDE.
2. Copy toàn bộ sang Query Tool của database `findback`.
3. Chạy toàn bộ. Data Output phải có **29 dòng PASS**.

Script tự tạo fixture với UUID ngẫu nhiên, bắt những lỗi được mong đợi và cuối
cùng ROLLBACK. Nó không phụ thuộc trạng thái của mẫu c100/c200 và không để lại
dữ liệu test. Nếu gặp lỗi ngoài dự kiến, xem Messages rồi chạy riêng `ROLLBACK;`.
Trong trường hợp đã gắn FK User/Post thật, cần đổi fixture cho các ID hợp lệ;
script này dành cho bản nháp chưa có các FK bên ngoài.

Phạm vi: luồng thành công, bằng chứng, thiếu/lệch trạng thái, sai actor, xác nhận
lặp, identity, xóa/sửa lịch sử, claim trùng, nhiều Return, Claim cạnh tranh và
rollback đồng bộ. Một Query Tool chỉ có một connection nên kiểm thử cạnh tranh
thực sự nằm ở phần hai tab hoặc Python dưới đây.

## Thực hành cả luồng, xem từng kết quả

Copy toàn bộ `010_manual_flow.sql` vào Query Tool. Script dùng Claim c200...001,
gọi bốn hàm theo thứ tự, xác nhận thêm lần nữa, SELECT view, rồi ROLLBACK để giữ
mẫu ban đầu. Có thể chạy từng câu từ BEGIN đến ROLLBACK để quan sát từng bước.
Nếu bỏ ROLLBACK và COMMIT thì Claim sẽ ở trạng thái kết thúc và không reset bằng seed.

Để thấy lỗi trực tiếp, chạy riêng câu sau với Auto commit:

```sql
-- Claim 003 có Return ARRANGED: chưa thể xác nhận.
SELECT * FROM claims_dev.confirm_return(
  (SELECT id FROM claims_dev.returns
   WHERE claim_id='c2000000-0000-4000-8000-000000000003'),
  'a2000000-0000-4000-8000-000000000003'
);
```

Kỳ vọng `23514: Return must be HANDED_OVER before confirmation`.
Nếu mẫu này đã được chuyển tiếp bằng tay, dùng script 008 cho kết quả lặp lại được.

## Test cạnh tranh bằng hai Query Tool

Mở hai tab Query Tool độc lập, cùng database. Mẫu c200...004 ban đầu đã HANDED_OVER.

Tab A, chạy và **chưa COMMIT**:

```sql
BEGIN;
SELECT * FROM claims_dev.confirm_return(
  (SELECT id FROM claims_dev.returns
   WHERE claim_id='c2000000-0000-4000-8000-000000000004'),
  'a2000000-0000-4000-8000-000000000004'
);
```

Tab B chạy chính khối trên. B phải chờ khóa của A. Quay lại A chạy `COMMIT;`.
B sẽ trả cùng Return, cùng `confirmed_at`. Sau đó chạy `COMMIT;` ở B.
Đây là test có lưu thay đổi lên mẫu 004; chạy lại vẫn trả kết quả hiện tại.

```sql
SELECT claim_id, claim_status, return_status, confirmed_at, returned_at,
       confirmed_at = returned_at AS timestamps_match
FROM claims_dev.claim_return_summary
WHERE claim_id='c2000000-0000-4000-8000-000000000004';
```

Kỳ vọng RETURNED / CONFIRMED và timestamps_match = true; bảng Returns vẫn chỉ
có một dòng cho Claim này.

## Kiểm tra tự động qua Docker

PowerShell từ thư mục gốc repo:

```powershell
docker cp scripts/sql/claims/. findback-pgadmin:/tmp/findback-claims-verify
foreach ($check in @('verify.py', 'verify_demo.py', 'verify_returns.py')) {
  docker exec -e PGHOST=postgres -e PGDATABASE=findback -e PGUSER=Hoan2308 findback-pgadmin /venv/bin/python3 "/tmp/findback-claims-verify/$check"
  if ($LASTEXITCODE -ne 0) { throw "Failed: $check" }
}
```

`verify.py` kiểm tra Claims nền trong schema tạm; `verify_demo.py` kiểm tra 17
ca gốc với mẫu c100 (cần mẫu còn trạng thái ban đầu); `verify_returns.py` kiểm tra
22 nhóm Returns, bao gồm fixture độc lập, SQL 29 ca, upgrade/downgrade, backfill,
FK User giả trong schema test và hai connection tạo/handover/xác nhận cạnh tranh.
Không chèn User/Post giả vào public. Script dùng credential local như hướng dẫn Claims.

## Cài mới, nâng cấp và tích hợp

- Database hiện tại đã áp dụng 006 và seed 007, không chạy lại 006.
- Cài mới: 001 → 006 → seed 003 (tùy chọn) → seed 007 (tùy chọn).
  Không chạy 005 rename trên cài mới vì 001 đã có file_path.
- 006 up giữ Claim/evidence cũ; backfill Return cho Claim đã RETURNED.
- 006 down xóa bảng Return/view/hàm mới, giữ Claim/evidence cùng trạng thái hiện tại.
  Đây là downgrade mất dữ liệu lịch hẹn/bàn giao; không dùng để reset dữ liệu cần giữ.
- Muốn gỡ schema: 006 down trước 001 down, không dùng CASCADE để bỏ qua phụ thuộc.
- 002 thêm FK Claim với User/Post; 009 thêm ba FK actor Return với User.
  Chỉ chạy sau khi thống nhất schema/UUID, có bảng cha thật và đã xử lý ID giả.
  Mỗi bước có file down tương ứng. Không tự động chạy tất cả file SQL theo tên.

Khi tích hợp, service cần xác thực actor và quyền chủ Post, khóa Post trước khi
gọi hàm (hàm khóa Claim rồi Return), đóng Post và ghi audit trong cùng transaction.
Các hàm nháp hiện chỉ đồng bộ Claim/Return; chưa có tác dụng đóng Post hoặc audit.
Schema/migration Alembic và model SQLAlchemy cuối cùng chờ Base/ID chung của nhóm.
