# Claims — bản thiết kế độc lập để tích hợp sau

Đây là bản nháp của phần Claims, chạy trong schema `claims_dev` thuộc database
`findback`. Không cần tạo bảng User/Post giả trong schema ứng dụng để làm phần này.
Schema PostgreSQL tương tự một vùng tên chứa bảng trong cùng database; không phải
một database riêng. Tham khảo [PostgreSQL schemas](https://www.postgresql.org/docs/17/ddl-schemas.html).

## Phạm vi và giả định đang chờ chốt

- Ba bảng nháp: `claims`, `claim_evidence`, `returns`. Chưa tạo API.
  Xem [Claims + Returns và hướng dẫn test toàn bộ](claims-returns-testing.md).
- ID tạm dùng UUID. Cần xác nhận kiểu ID với nhóm Identity/Posts trước tích hợp.
- Một FOUND post đại diện một món đồ; nếu nhiều post cùng chỉ một món đồ,
  cần thống nhất `item_id` chung trước khi có thể chống trả trùng theo món đồ.
- Bản nháp cho gửi lại sau REJECTED; đây là chính sách tạm thời của unique index,
  cần chốt lại trong SETUP-01. Chưa có luồng API gửi lại hoặc hủy claim.
- UUID `found_post_id`, `claimant_id`, `decided_by`, `returned_by` hiện chỉ là
  giá trị tham chiếu. Chưa có FK bên ngoài, nên chưa bảo đảm các đối tượng tồn tại.
- Không coi đây là migration Alembic/model SQLAlchemy hoàn chỉnh. Repo chưa có
  Alembic env, dependency hoặc Base chung. Nhóm cấu hình sẽ chuyển DDL đã chốt
  thành migration Alembic, khai báo model và thứ tự phụ thuộc cùng Identity/Posts.

## Xem và chạy trong pgAdmin

Chọn `findback` → Query Tool. Mở file bằng nút Open File và chạy script.

1. `scripts/sql/claims/001_draft_up.sql`: tạo schema, bảng, index, trigger.
   Chỉ chạy một lần; script cố ý báo lỗi nếu đối tượng đã tồn tại để tránh giấu
   khác biệt schema. Các câu DDL nằm trong một transaction.
2. `006_returns_up.sql` mở rộng với Returns, hàm và trigger đồng bộ.
   Database local hiện tại đã có cả hai bước; không chạy lại script up.
3. Refresh `Schemas`, mở `claims_dev` → Tables → `claims` / `claim_evidence` / `returns`.
4. Xem cấu trúc qua Columns, Constraints, Indexes; xem dữ liệu bằng
   View/Edit Data → All Rows hoặc câu SQL dưới đây.

```sql
SELECT * FROM claims_dev.claims ORDER BY created_at DESC;
SELECT * FROM claims_dev.claim_evidence ORDER BY created_at DESC;
SELECT * FROM claims_dev.claim_return_summary ORDER BY claim_id;
```

Gỡ `006_returns_down.sql` trước nếu đã cài Returns. `001_draft_down.sql` sau đó
xóa hai bảng Claims/evidence và dữ liệu của bản nháp. Chỉ dùng khi cần
reset dữ liệu thử hoặc kiểm thử downgrade; không chạy trên dữ liệu cần giữ.
Script không dùng CASCADE để tránh xóa phụ thuộc ngoài dự kiến. Nếu một script
gặp lỗi trong pgAdmin, chạy `ROLLBACK;` trước khi sửa rồi chạy lại.

Bản nháp ban đầu đặt tên cột đường dẫn là `storage_key`. Để khớp đề xuất repo,
cột này đã được đổi thành `file_path`. Với database còn tên cũ, chạy một lần
`005_evidence_file_path_up.sql`; script chỉ đổi tên, giữ dữ liệu và CHECK hiện có.
`005_evidence_file_path_down.sql` đảo lại tên cột mà không xóa dữ liệu.
Database tạo mới bằng `001_draft_up.sql` đã có `file_path`, không chạy bước 005 up.
Đường dẫn có thể NULL nếu bằng chứng chỉ có nội dung; nếu chỉ đính kèm file thì
`file_path` phải khác NULL và không rỗng.

## ERD

```mermaid
erDiagram
    USERS ||--o{ CLAIMS : submits
    POSTS ||--o{ CLAIMS : receives
    CLAIMS ||--o{ CLAIM_EVIDENCE : contains
    CLAIMS ||--o| RETURNS : tracks
    CLAIMS {
        uuid id PK
        uuid found_post_id "planned FK"
        uuid claimant_id "planned FK"
        varchar status
        uuid decided_by "planned FK"
        timestamptz decided_at
        text rejection_reason
        uuid returned_by "planned FK"
        timestamptz returned_at
        timestamptz created_at
        timestamptz updated_at
    }
    CLAIM_EVIDENCE {
        uuid id PK
        uuid claim_id FK
        text private_content
        text file_path
        timestamptz created_at
    }
```

USERS/POSTS trong hình là phụ thuộc thiết kế, chưa được tạo bởi script Claims.
`claim_evidence.claim_id` đã có FK thực, `ON DELETE RESTRICT`.

## Trạng thái MVP đề xuất

| Từ | Đến | Điều kiện dữ liệu |
| --- | --- | --- |
| Tạo mới | PENDING | Chưa có quyết định hoặc xác nhận trả |
| PENDING | APPROVED | Có decided_by/decided_at; chưa có claim thắng khác trên post |
| PENDING | REJECTED | Có decided_by/decided_at và lý do không rỗng |
| APPROVED | RETURNED | Tự đồng bộ khi Return CONFIRMED, actor/thời gian khớp |
| REJECTED / RETURNED | Không chuyển tiếp | Trigger chặn cập nhật trạng thái kết thúc |

Trigger chặn khởi tạo trạng thái khác PENDING, chuyển trạng thái sai, đổi ID,
đổi post/người gửi/thời điểm tạo, viết lại quyết định đã duyệt và xóa claim
RETURNED. Hai request xác nhận phải dùng UPDATE có điều kiện như phần dưới.
Việc gọi lại UPDATE vô điều kiện trên trạng thái kết thúc sẽ bị từ chối.
Các quyền nghiệp vụ chưa thể suy ra từ các UUID này.

## Những gì đã bảo vệ ở database

- Một cặp post/người gửi chỉ có một claim PENDING hoặc APPROVED.
- Một post chỉ có một claim APPROVED hoặc RETURNED, kể cả transaction cạnh tranh.
- Bằng chứng phải có nội dung hoặc file_path không rỗng và phải thuộc claim có thật.
- Claim đã trả không được đổi hoặc xóa bằng DML thông thường.
- PUBLIC không được cấp quyền schema/bảng. Chủ schema và superuser vẫn truy cập được.

Unique index chỉ bảo vệ số claim thắng theo post; không thay thế điều kiện
ủy quyền, trạng thái post hoặc xác nhận bàn giao. Tham khảo
[partial unique indexes](https://www.postgresql.org/docs/17/indexes-partial.html).

## Quyền bằng chứng và phần phải nối khi tích hợp

| Đối tượng | Quyền đề xuất cần service kiểm tra |
| --- | --- |
| Người gửi claim | Xem bằng chứng của mình; bổ sung khi PENDING |
| Chủ FOUND post tương ứng | Xem để xác minh |
| Admin | Theo quyền xử lý/kiểm duyệt đã chốt |
| Người dùng khác, API công khai, matching | Không được xem nội dung hoặc đường dẫn |

Lưu file ở kho private, `file_path` là đường dẫn tương đối trong kho private,
không phải URL công khai. Mỗi lần tải cần
kiểm tra quyền trong luồng API contract của module. Tách bảng và REVOKE không
tự cung cấp phân quyền theo từng người dùng ứng dụng. Tài khoản PostgreSQL
Hoan2308 là tài khoản database, không phải hàng users hay danh tính người gọi API.

Khi có User/Post, service/trigger tích hợp phải kiểm tra: FOUND post tồn tại,
chưa trả, không tự claim; ai duyệt; ai xác nhận; điều kiện phiên bàn giao.
Không dùng CHECK tham chiếu sang bảng khác cho các quy tắc này.

## Ghép với các phần khác

1. Nhận migration/schema User/Post và thống nhất tên schema/bảng/cột, kiểu ID,
   xóa mềm, trạng thái Post, quyền và Base/session/Alembic dùng chung.
2. Điều chỉnh bản nháp nếu nhóm dùng ID khác UUID. Dữ liệu thử chỉ được giữ khi
   có ánh xạ đến ID thật; không tự đổi UUID sang BIGINT một cách máy móc.
3. Tạo bảng cha từ migration của nhóm phụ trách trước.
4. Rà soát `002_external_fks_up.sql`, thay `public.users/posts` bằng tên thật
   nếu khác. Sau khi sửa hoặc bỏ dữ liệu thử mồ côi, chạy script để thêm bốn FK.
   PostgreSQL xác thực cả dữ liệu hiện có; lỗi nào cũng rollback toàn bước.
5. `002_external_fks_down.sql` tháo riêng bốn FK, không xóa bảng cha hay dữ liệu.
6. Đưa DDL đã duyệt vào migration Alembic cùng model SQLAlchemy. Nếu nhóm chốt
   các bảng trong `public`, tạo chúng tại `public` ở migration chính thức;
   không mang schema nháp và dữ liệu thử vào bản triển khai.
7. Kiểm thử lại nghiệp vụ, quyền và cạnh tranh với User/Post/Return/audit thật.

File SQL là nguồn bàn giao thiết kế có thể sửa/review trong Git. Việc tạo FK
không tự gộp hay ánh xạ dữ liệu của các thành viên. Chưa chạy bước 002 trên
database ứng dụng khi các bảng cha chưa được cung cấp.

## Transaction để nhóm tích hợp thực hiện

Tất cả luồng tạo/duyệt/xác nhận dùng thứ tự khóa Post → Claim → Return và
kiểm tra lại điều kiện sau khi khóa. Trong một transaction:

1. Khóa Post, Claim và Return có liên quan bằng SELECT FOR UPDATE.
2. Kiểm tra quyền actor, trạng thái và điều kiện bàn giao.
3. Gọi hàm xác nhận, hàm khóa Claim/Return, kiểm tra actor và đồng bộ hai bảng:

```sql
SELECT * FROM claims_dev.confirm_return(:return_id, :actor_id);
```

4. Đóng Post và ghi audit cùng transaction. Nếu dùng thông báo
   bên ngoài thì cần outbox/gửi sau commit, không gửi trong transaction có thể rollback.
5. Hàm trả nguyên dòng hiện tại nếu đã CONFIRMED. Tầng tích hợp phải phân biệt
   lần chuyển trạng thái với request lặp trước khi ghi audit/thông báo, hoặc dùng
   ràng buộc/outbox để tránh tác dụng phụ trùng; không phát sinh lại khi gọi lặp.

SQL nháp đồng bộ Claim/Return trong một transaction; chưa tích hợp Post/audit
hoặc bảo đảm cùng một món đồ được đăng trong nhiều post.

## Kiểm tra độc lập

### Dữ liệu để thực hành trong pgAdmin

`scripts/sql/claims/003_demo_seed.sql` thêm 8 claim và 7 bằng chứng giả.
Các UUID User/Post đều là giá trị thử, không phải tài khoản/tin thật. `file_path`
chỉ minh họa đường dẫn, không có file ảnh thật. Script đi qua các trạng thái bằng
trigger đang bật; không tắt trigger để chèn dữ liệu cuối luồng.

| Đuôi ID claim | Trạng thái ban đầu | Dùng thử |
| --- | --- | --- |
| 001 | PENDING | Duyệt, trả, xác nhận lặp; có bằng chứng |
| 002 | PENDING | Claim cạnh tranh cùng post với 001; bằng chứng file giả |
| 003 | PENDING | Từ chối và kiểm tra lý do |
| 004 | APPROVED | Xác nhận trả, chặn sửa quyết định |
| 005 | REJECTED | Chặn mở lại trạng thái kết thúc |
| 006 | RETURNED | Chặn sửa/xóa claim đã trả |
| 007 | PENDING | Cạnh tranh với claim 004 đã APPROVED |
| 008 | PENDING | Cạnh tranh với claim 006 đã RETURNED; chưa có bằng chứng |

ID đầy đủ có dạng `c1000000-0000-4000-8000-000000000001`.
Chạy lại seed không ghi đè những dòng đã có; nó không reset trạng thái bạn đã sửa.
Dữ liệu User/Post giả phải được loại khỏi bản tích hợp hoặc ánh xạ sang ID thật.

Mở `004_demo_try.sql`, bôi đen và chạy từng ca được đánh số. Ca 02/03 dùng
BEGIN/ROLLBACK để bạn thấy chuyển trạng thái rồi khôi phục dữ liệu ban đầu.
Ca 04–16 cố ý gây lỗi, chạy từng câu với Auto commit; nếu session đang ở trạng
thái transaction lỗi thì chạy riêng `ROLLBACK;` trước khi tiếp tục.
Không chạy toàn bộ file như một script thành công: nó chứa các lỗi kỳ vọng.
Ca 17 xem định nghĩa function, trigger, constraint và index.

Phân biệt lỗi: `23514` có thể từ trigger hoặc CHECK (đọc Messages để biết nguồn),
`23505` là unique index, `23503` là khóa ngoại. `claims_dev.guard_claim_state()`
được trigger gọi tự động khi INSERT/UPDATE/DELETE; không gọi trực tiếp bằng SELECT.
Sau bước 006 có thêm bốn hàm thao tác và ba hàm trigger cho Returns, xem
[hướng dẫn tổng hợp](claims-returns-testing.md). `pg_get_functiondef` chỉ đọc định nghĩa.

`verify_demo.py` kiểm tra tất cả 17 ca mẫu và việc chạy lại seed, giữ nguyên
dữ liệu cuối lần kiểm thử. Chạy ngay sau seed, trước khi sửa trạng thái mẫu:

```powershell
docker cp scripts/sql/claims/. findback-pgadmin:/tmp/findback-claims-verify
docker exec -e PGHOST=postgres -e PGDATABASE=findback -e PGUSER=Hoan2308 findback-pgadmin /venv/bin/python3 /tmp/findback-claims-verify/verify_demo.py
```

### Kiểm thử draft trong schema tạm

`verify.py` chạy trong schema tạm ngẫu nhiên, kiểm tra DDL lên/xuống, FK bằng
chứng, trạng thái, claim trùng, duyệt và xác nhận cạnh tranh bằng hai connection.
Script cũng dùng User/Post tối giản chỉ trong schema test để kiểm tra bước thêm
FK, gồm rollback khi dữ liệu mồ côi. Không tạo User/Post giả trong public.
Chạy trong container pgAdmin hiện có, từ thư mục gốc bằng PowerShell:

```powershell
docker cp scripts/sql/claims/. findback-pgadmin:/tmp/findback-claims-verify
docker exec -e PGHOST=postgres -e PGDATABASE=findback -e PGUSER=Hoan2308 findback-pgadmin /venv/bin/python3 /tmp/findback-claims-verify/verify.py
```

Script dùng PGPASSWORD nếu được cấp, hoặc PGADMIN_DEFAULT_PASSWORD trong
container local (hiện trùng mật khẩu database). Không in mật khẩu ra output.
Đây là kiểm thử draft, chưa phải kiểm thử phân quyền ứng dụng.

## Nội dung đề xuất đưa vào SETUP-01

- Claim có bốn trạng thái mới; chốt cách xử lý CANCELLED của tài liệu cũ.
- Giữ hay đổi bảng returns; mapping Claim.RETURNED với Return.CONFIRMED.
- Quyền duyệt/xác nhận và quyền đọc/sửa bằng chứng.
- UUID hay BIGINT, schema đích, tên bảng/cột, thứ tự revision Alembic.
- Một FOUND post = một món đồ; nếu không đúng cần item_id dùng chung.
- Có cho gửi lại sau REJECTED; xử lý hủy, tranh chấp và post đóng.

Đây là danh sách đề xuất trong repo, chưa cập nhật issue SETUP-01 bên ngoài.
