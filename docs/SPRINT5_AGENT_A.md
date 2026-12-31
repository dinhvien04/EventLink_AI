# Sprint 5 · Agent A · QA frontend

[PR #67](https://github.com/dinhvien04/EventLink_AI/pull/67) · `qa/sprint5-agent-a-frontend` → `main` tại `f9e3580a385d9f0a074b787d6348f0e400d7e460` (đã có #59 và lịch sử #14). [Commit mới nhất](https://github.com/dinhvien04/EventLink_AI/pull/67/commits). Chỉ thay đổi `tests/ui/sprint5-agent-a.spec.ts` và tài liệu này.

## Kiểm thử hồi quy

Mốc 1 tại `a68a72c` đã qua [EventLink CI](https://github.com/dinhvien04/EventLink_AI/actions/runs/52799767182). Hai ca đầu kiểm tra lỗi 503. Mốc 2 mở rộng thành sáu ca.

1. Catalog và concerts cùng trả 503 ở 320 px. Ẩn lỗi nội bộ, chuyển VI → EN, dùng Enter để thử lại và phục hồi.
2. Lỗi khi lọc thể thao. Giữ nguyên bộ lọc khi thử lại và không thay kết quả bằng concert.
3. Giới hạn 429. Chờ người dùng thử lại trên đúng API.
4. Lúc 00:01 giờ Việt Nam. Ẩn lịch đã hết hạn, giữ sự kiện nhiều ngày và hai suất trùng tên. Đi tiếp từ trang rỗng, bảo toàn cursor có ký tự đặc biệt và dừng khi cursor lặp.
5. Phản hồi Âm nhạc về sau Thể thao. Không cho kết quả cũ thay lựa chọn mới.
6. Kiểm tra tràn ngang, focus liên kết chi tiết, chế độ giảm chuyển động, tiết kiệm dữ liệu và giá chưa biết ở 320, 375, 390, 768, 1024, 1440, 1920 px. Đổi ngôn ngữ sau khi đổi kích thước.

Các ca dùng đồng hồ cố định và fixture cục bộ. Theo dõi lỗi JS, hydration, chặn các lệnh ghi và yêu cầu AI/tìm kiếm ngoài dự kiến trên các tuyến đã khai báo. Không thêm dependency, không sửa runtime, không dùng dữ liệu production.

## Kết quả ban đầu

- Nhánh QA trên main · PASS npm ci, lint, typecheck, build, npm test (29), lệnh Node của CI (272 đạt, 12 bỏ qua do cần Neon riêng), Playwright toàn bộ (81 ca, gồm 6 ca mới). Lint đã chạy lại độc lập sau khi Playwright dọn thư mục test-results trong lúc ESLint đọc.
- Bản ghép cục bộ #60 `735f462`, #61 `6d71107`, #62 `f2f048a` · PASS build, lệnh Node (284 đạt, 12 bỏ qua), Playwright toàn bộ ở mốc 1 (88 ca). Thử riêng trên mobile 390 px với fixture của #62, lọc Âm nhạc → Gợi ý cho tôi → nhập Hanoi, không đồng ý lưu → Chi tiết → Xem vé 3D → Escape → Quay lại khám phá. PASS, giữ bộ lọc, có cảnh báo vé minh họa, một lượt gọi AI giả lập, không lưu lựa chọn và không tải lại catalog.
- Vercel báo thành công cho mốc 1. Kiểm thử trình duyệt Preview bị chặn do HTTP 302 sang Vercel SSO. Không đăng nhập hoặc vượt bảo vệ.
- Đang kiểm tra thêm trên bản tích hợp Sprint 5 của Principal. Chưa kết luận về production.

## Chạy lại

Sau khi cài dependency và build, dùng `npm run test:e2e -- tests/ui/sprint5-agent-a.spec.ts`. Để hoàn tác, bỏ hai tệp trong PR. Không cần rollback dữ liệu.
