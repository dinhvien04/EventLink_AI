# Điều kiện hồi quy

| Phạm vi | Dấu hiệu cần kiểm tra |
|---|---|
| HOLD | Tái tạo đúng byte ở mốc cố định. Không mất candidateId, thay quyền hoặc chuyển trạng thái khi chưa duyệt |
| Catalog | Bảy batch tạo 69 ID trên SQLite cô lập. Hàng đợi rỗng, 0 liveWrites. Tại mốc Sprint 7, 2 PENDING_REVIEW và 1 ACCURACY_REVIEW. Sau khi lịch hết hạn, kiểm tra lý do đổi trạng thái |
| Discovery | Fixture cố ý có một job dead sau 4 lần thử, một đề xuất chờ duyệt, chạy lại không nhận job, không ghi catalog |
| Map | Kiểm tra bbox sát biên, cursor, không trùng ghim, danh sách vẫn tìm được khi 503. Không tự xin GPS |
| AI | Kiểm tra địa phương, hỏi tiếp, vé đứng, miễn phí và chi phí toàn nhóm bằng mock |
| UI | [Hành vi](../design/UI_UX.md), điều hướng bàn phím và màn hình hẹp |

## Smoke chỉ đọc

Truyền đúng origin Preview vào [script smoke](../../scripts/smoke-preview.ts). Không đưa token hoặc query vào URL. Với production chỉ chạy khi đã được giao kiểm tra. Dùng đối số `--production` sau origin chính thức.

- BLOCKED có thể do SSO. Tách quyền truy cập Preview khỏi tình trạng ứng dụng.
- PASS vẫn cần kiểm tra `mapReady`. Xem rows, pages, expired và staleSnapshot. Hai trang mẫu không thay thế phép đếm toàn bộ catalog.
- Ghi rõ SHA, thời điểm, số bài bỏ qua và môi trường. Tham khảo [QA cũ](reports/qa-production/) khi cần tái hiện sự cố.
