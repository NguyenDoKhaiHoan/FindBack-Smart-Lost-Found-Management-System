# Script hỗ trợ

Nơi đặt script setup môi trường, seed dữ liệu demo và tác vụ dự án khi có nhu cầu thực tế.

Mỗi script cần mô tả cách chạy, tham số, môi trường tác động và điều kiện tiên quyết. Seed dùng dữ liệu giả; không đưa secret, bằng chứng hoặc thông tin người dùng thật vào Git. Các script thay đổi dữ liệu cần kiểm tra đúng môi trường trước khi chạy.

Có [script SQL Claims nháp](sql/claims/001_draft_up.sql) và
[hướng dẫn chạy, reset và tích hợp](../docs/database/claims.md).

File [claims_returns_all_in_one.sql](sql/claims/claims_returns_all_in_one.sql)
gồm tạo ba bảng, dữ liệu mẫu, function, trigger và 61 test; xem
[cách chạy và kết quả rà soát](../docs/database/claims-returns-bundle.md).
