# Sprint 7 · Bàn giao frontend

[PR #81](https://github.com/dinhvien04/EventLink_AI/pull/81) từ `feat/sprint7-premium-experience` vào `main`, nền V4 sau Sprint 6 tại `f9ed072`. [Đánh giá giao diện và ảnh đối chiếu](SPRINT7_UI_REVIEW.md).

| Mốc | Thay đổi và cách kiểm tra |
| --- | --- |
| `3a32a0d` | Mở trang chủ, chọn thành phố, concert hoặc vé miễn phí. Chỉ tải video khi bấm phát. Chuyển cảnh và bật giảm chuyển động để kiểm tra ảnh nền. |
| `ce590d1` | Mở bản đồ, thử danh sách, ghim, cụm ghim, phím Escape, bảng kéo, trạng thái ngoại tuyến và từ chối GPS. Khoảng cách tính tại thiết bị. |
| `25b0dca` | Kiểm tra lịch, giá theo hạng, thời điểm đọc nguồn, ICS và lịch sử vé. Trong Trợ lý, so sánh, sao chép và mở công cụ theo ID. Sửa cập nhật thuộc tính ghim để qua lint. |
| `8eb3dc1` | Mở lịch cá nhân và thử một lượt đọc thiếu dữ liệu. Trong dự toán, tách tiền ăn, để trống phát sinh và thử vượt trần. |
| `6fa2937` | Tab chủ đề chỉ lọc lịch, tránh thay đổi chiều cao phần nổi bật khi quay lại từ chi tiết. Giữ nguyên bài kiểm tra vị trí cuộn, bộ lọc và cursor. |

## API và quyền riêng tư

- Không sửa API, luồng tìm kiếm, quota, Neon, migrations hoặc cấu hình triển khai. Không thêm dependency. Không gọi nhà cung cấp production khi kiểm thử.
- Trợ lý trả một phản hồi JSON. Chỉ hiện trạng thái chờ trong lúc xử lý. Nếu cần streaming, backend cần công bố dạng luồng, cách kết thúc, báo lỗi và gắn nguồn với câu trả lời.
- WatchRecord hiện thiếu giờ diễn. Khi người dùng mở lịch, frontend dùng GET chi tiết theo ID, tối đa 12 ID mỗi đợt và ba yêu cầu đồng thời, timeout 8 giây mỗi yêu cầu. Đóng lịch sẽ hủy lượt đọc. Có thể giảm số cuộc gọi bằng cách bổ sung startsAt, endsAt và trạng thái lịch có bằng chứng vào phản hồi watchlist.
- Liên kết bản đồ chỉ mang ID. Không có tọa độ hợp lệ thì không vẽ ghim. GPS chỉ bật sau thao tác của người dùng. Lớp đường phố bên ngoài cần bật riêng. Danh sách thành phố lấy từ các trang catalog đã đọc.
- Ảnh theo chủ đề là minh họa. Giá thiếu bằng chứng không quy đổi thành miễn phí. Giá người dùng nhập trong dự toán không xác nhận giá bán hay tồn vé.

## Kiểm thử local

Node 24, Chromium, bản build production local. Dữ liệu phát lại từ repo và fixtures kiểm thử. Không đo trực tiếp production.

| Kiểm tra | Kết quả |
| --- | --- |
| Lint, typecheck, build, git diff --check | Đạt |
| npm test | 168/168 |
| Bộ Node đầy đủ gồm cả UI | 435 đạt, 0 lỗi, 12 bỏ qua theo điều kiện môi trường |
| Playwright Sprint 7 và Back mobile | 11/11, gồm sáu tuyến × bảy chiều rộng |
| Toàn bộ Playwright | Xem [Checks của PR](https://github.com/dinhvien04/EventLink_AI/pull/81/checks) theo SHA cuối |

```sh
npm ci --no-audit --no-fund
npm run lint
npm run typecheck
npm test
node --experimental-strip-types --test tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts
npm run build
npm run test:e2e
```

Playwright cần Chromium cài sẵn hoặc biến PLAYWRIGHT_CHROMIUM_EXECUTABLE. Khi cần hoàn tác, revert thay đổi frontend của PR theo thứ tự ngược. Không có thao tác phục hồi dữ liệu.
