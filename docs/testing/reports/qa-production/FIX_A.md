# Agent A · Sửa giao diện sau QA ngày 29/12/2026

[PR #48](https://github.com/dinhvien04/EventLink_AI/pull/48) · `fix/qa-a-ui` → `main` · base `6c80f7ccd96629b4ec627d1d9882f53d5b94500d`

- P1 · `a76009cef0b50d6b0c8f886659ffdfc14d5e007e` · A01–A02
- P2/P3 · `5103a1223d76285fc4d39670f63c182267c3c50e` · A03–A07

## Kết quả trước và sau

Cột trước lấy từ [báo cáo production](https://github.com/dinhvien04/EventLink_AI/blob/qa/agent-a-frontend/docs/qa-production/AGENT_A_FRONTEND.md). Cột sau ghi nhận trên bản build Next.js cục bộ. Playwright chặn các API liên quan bằng fixture theo contract. Các ID công khai Bách Thuận `event_1f7fce6320b1b83afb141249` và Đồng Nai `event_d94500479b6a12a60cf187d7` dùng để tái hiện hai kiểu nguồn. Tên, lịch, trạng thái vé và ví dụ người bán trong test đều là dữ liệu kiểm thử.

| Mã và thao tác | Trước trên production | Sau trên Chromium cục bộ |
| --- | --- | --- |
| A01 · Mở chi tiết và xác minh vé | 5 lần HTTP 400 bị diễn giải thành lỗi dịch vụ và có thể thử lại liên tục. | Lịch chỉ có nguồn sự kiện nhận HTTP 200, `UNKNOWN`, `checkedAt: null`, `TICKET_VERIFICATION_UNAVAILABLE`. Hiện hướng dẫn và liên kết lịch, không xác nhận giá hay còn chỗ. Chỉ một yêu cầu kể cả khi chuyển VI → EN. Phân biệt tham chiếu sai (400), giới hạn (429) và gián đoạn (503). Chỉ 503 trong ba mã này có một lượt thử lại. Kiểm tra riêng trường hợp người bán hợp lệ có bằng chứng còn mới. |
| A02 · Gửi câu hỏi khi AI trả 503 | Không nhận được câu trả lời, thiếu đường chuyển sang tìm sự kiện. | Giữ bản nháp khi lỗi, không tạo câu trả lời. Liên kết tìm trực tiếp mở `/`, không đưa nội dung câu hỏi vào URL. |
| A03 · Từ danh sách concert, lọc từ khóa không khớp | Kết quả trống bị hiểu thành chưa đồng bộ. | Hiện “Không có concert phù hợp” theo bộ lọc đã áp dụng. Đổi sang EN và bấm “Clear filters” trong vùng kết quả khôi phục danh sách. |
| A04 · Mở nguồn trong chi tiết | Thấy `culture`, `event_identity`, `startsAt` và giờ UTC cạnh giờ Việt Nam. | Bách Thuận hiện “Văn hóa” và “Thông tin sự kiện”, EN hiện “Culture” và “Event details”. 08:30Z hiển thị thành 15:30 UTC+7, giữ liên kết gốc. Không suy đoán múi giờ cho chuỗi thiếu offset. |
| A05 · Nhập khoảng ngày ngược rồi chuyển EN trên Khám phá và Concert Hub | Lỗi vẫn bằng tiếng Việt. | Thông báo đổi ngôn ngữ ngay. Chọn hai ngày bằng nhau gửi được yêu cầu và xóa lỗi. |
| A06 · Tìm từ trang chủ rồi quay lại | Nút ghi danh mục concert dù mở toàn bộ sự kiện. | “Quay lại danh mục sự kiện” / “Back to event catalog” mở đúng danh mục chung. |
| A07 · Mở menu, đưa focus vào liên kết rồi nhấn Escape | Menu vẫn mở. | Đóng menu, `aria-expanded=false` và focus về nút mở ở 390 và 768 px. |

### Ảnh chụp cục bộ ở 320 px

Ảnh được cắt theo từng thành phần, dùng lịch Đồng Nai mô phỏng với giờ ví dụ 10:00Z và lỗi AI 503. Không có thông tin tài khoản hoặc khóa dịch vụ.

| Vé chưa xác định | Nguồn lịch | AI gián đoạn |
| --- | --- | --- |
| ![Liên kết xem nguồn lịch](evidence/agent-a-fix/ticket-fix.jpg) | ![Nguồn thứ cấp, giờ Việt Nam](evidence/agent-a-fix/source-fix.jpg) | ![Chuyển sang tìm trực tiếp](evidence/agent-a-fix/ai-fix.jpg) |

## Phạm vi thay đổi

- `src/components/event-detail.tsx`, `common.tsx`, `assistant.tsx` xử lý xác minh theo từng lựa chọn vé, nguồn và lỗi trợ lý.
- `src/components/concert-hub.tsx`, `discover.tsx`, `discovery-catalog.tsx`, `shell.tsx` xử lý lọc, ngày, nhãn và điều hướng bàn phím.
- `src/lib/event-labels.ts` và `src/styles/eventlink.css` trình bày nguồn, nhãn VI/EN, thời gian và ngắt dòng trên màn hình nhỏ.
- `tests/ui/qa-a.spec.ts` thêm 16 ca hồi quy. A01 kiểm tra VI/EN ở 320, 390, 768 và 1440 px, bao gồm kiểm tra tràn ngang. Các luồng khác kiểm tra tại kích thước liên quan đến lỗi.

## Kiểm thử

Đã tái hiện thất bại trước khi sửa với các tình huống thiếu hướng dẫn xác minh, 400, 503 AI, lọc trống, nhãn nguồn, lỗi ngày, nút quay lại và Escape. Trong lần chạy tổng hợp đầu, bộ chọn A06 khớp cả tiêu đề danh mục lẫn thông báo trống. Đã yêu cầu khớp chính xác tiêu đề rồi chạy lại toàn bộ.

| Lệnh | Đạt | Lỗi | Bỏ qua |
| --- | ---: | ---: | ---: |
| `npm run lint` | 1 | 0 | 0 |
| `npm run typecheck` | 1 | 0 | 0 |
| `npm run build` | 1 | 0 | 0 |
| `npm test` | 29 | 0 | 0 |
| `node --experimental-strip-types --test tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts` | 234 | 0 | 12 |
| `npm run test:e2e -- --workers=2 --output=/tmp/a-final-e2e` | 73 | 0 | 0 |

Các bộ có phần giao nhau. 29 test UI nằm trong bộ Node chung, 16 ca mới nằm trong Playwright. Dùng Chromium qua `PLAYWRIGHT_CHROMIUM_EXECUTABLE`, máy chủ tại `127.0.0.1:3100`. Có thể chạy riêng bằng `npm run test:e2e -- tests/ui/qa-a.spec.ts`.

## Cần Principal kiểm tra khi tích hợp

- 12 test phụ thuộc Neon cô lập tự bỏ qua. Giữ nguyên điều kiện an toàn và chờ CI của repository.
- Kiểm tra lại hai ID khi ghép API của Agent B. Nếu máy chủ còn trả 400, giao diện vẫn xử lý là tham chiếu sai. Chỉ phản hồi đúng contract mới kích hoạt hướng dẫn cho lịch chưa xác minh được vé.
- A02 xử lý trải nghiệm lỗi. Cần kiểm tra riêng khả năng trả lời của AI với dịch vụ được cấu hình. Chưa xác nhận production sau sửa.
- Không sửa backend, schema hay cấu hình dịch vụ. Không dùng khóa thật, ghi Neon production, merge hoặc deploy.
