# Sprint 5 · Agent A · QA frontend

Nhánh `qa/sprint5-agent-a-frontend` từ `main` tại `f9e3580a385d9f0a074b787d6348f0e400d7e460` (đã có #59). Phạm vi chỉ gồm kiểm thử và tài liệu.

## Mốc 1 · Danh mục

- Hai test trong `tests/ui/sprint5-agent-a.spec.ts` tái hiện hai API cùng trả 503 rồi khôi phục ở 320 px và lỗi 503 khi đang lọc thể thao. Kiểm tra VI/EN, thử lại bằng bàn phím, không hiển thị chẩn đoán nội bộ, không tự tìm kiếm hay chuyển bộ lọc sang catalog concert.
- PASS trên main cục bộ với Chromium 158 qua `PLAYWRIGHT_CHROMIUM_EXECUTABLE`. Dữ liệu tổng hợp trong Playwright. Không dùng Neon hay khóa tìm kiếm.
- Đang kiểm tra thêm mốc giờ Việt Nam, quyền riêng tư, responsive và bản ghép tạm thời của #60, #61, #62. Chưa kết luận về production.
- Tiếp tục bằng `npm run test:e2e -- tests/ui/sprint5-agent-a.spec.ts` sau khi build. Để hoàn tác, bỏ hai tệp của PR này.
