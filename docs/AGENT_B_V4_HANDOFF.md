# EventLink AI V4 · Chi tiết sự kiện và điều hướng

Nhánh `feat/v4-event-experience` dựa trên `main` tại `f9e3580` (PR #59). Phạm vi gồm frontend, kiểm thử Playwright và tài liệu. Giữ nguyên bố cục trang chủ, API, database, AI, các gói npm và cấu hình triển khai.

## Lỗi quay lại danh sách

Trước khi sửa, hai bài Playwright mới trên bản gốc tái hiện được việc mất từ khóa “Hòa nhạc” khi bấm “Quay lại khám phá” và mất chủ đề “Âm nhạc” khi dùng Back. Component danh sách bị tháo khỏi cây React khi vào trang chi tiết. Liên kết cũ mở một lượt duyệt mới, trong khi nút Back không còn đủ hàng để cuộn về vị trí cũ.

- `src/lib/list-return.ts` ghi lại trạng thái khi mở chi tiết trong cùng tab. Chỉ một mã tham chiếu được thêm vào mục lịch sử hiện tại. Từ khóa, bộ lọc, dữ liệu và cursor của lần chuyển trang gần nhất nằm trong bộ nhớ của tab.
- Khám phá giữ cả nội dung đang nhập, bộ lọc nâng cao, kết quả đã nhận, lọc cục bộ và số trang. Danh mục giữ chủ đề, các lịch đã gộp, cursor tiếp theo và dữ liệu cho dải ảnh. Concert Hub và lịch concert giữ riêng nội dung đang nhập và truy vấn đã áp dụng.
- Khi quay lại, danh sách dựng lại từ dữ liệu đã nhận, sau đó khôi phục tiêu điểm, vị trí cuộn dọc và hai dải cuộn ngang. Không tự gửi lại yêu cầu tìm kiếm. Các hàm kiểm tra thời hạn và trạng thái vé vẫn chạy theo đồng hồ hiện tại.
- Liên kết trong trang chi tiết dùng lịch sử khi có lượt mở tương ứng. Truy cập trực tiếp vẫn có liên kết về Khám phá hoặc Concert Hub. Tải lại toàn bộ trang, mở tab mới hoặc xóa không gian làm việc sẽ mất trạng thái tạm. Muốn cập nhật danh sách, dùng nút làm mới hoặc gửi tìm kiếm mới.

## Giao diện và vé

Giữ ảnh, Inter, Play và màu có sẵn của V4. Phân tách phần nội dung bằng đường kẻ trên nền tối, tăng độ rõ của hạng vé được chọn và tách thao tác theo dõi khỏi liên kết danh sách. Khi đang tải, trang có khung chờ và thông báo trạng thái. Danh mục rỗng có đường quay về tất cả chủ đề hoặc ô tìm kiếm.

Vé chỉ hiện sau khi máy chủ xác nhận sự kiện. Cảnh báo **“Vé minh họa · Không dùng để vào cửa”** nằm ngoài hai mặt vé. Thao tác nghiêng và lật dùng hai lớp biến đổi riêng. Cập nhật theo khung hình, tôn trọng cuộn dọc, đặt lại khi hủy thao tác hoặc đóng hộp thoại. Khi bật giảm chuyển động hoặc tiết kiệm dữ liệu, người dùng vẫn đổi mặt vé tức thì. Không thêm cơ chế phát hành vé, giữ chỗ hay thanh toán.

## Cách kiểm tra lại

1. Tìm sự kiện, lọc nguồn, sang trang 2, mở chi tiết rồi bấm “Quay lại khám phá”. Kiểm tra từ khóa, bộ lọc, trang, tiêu điểm và vị trí cuộn. Kiểm tra số lần gọi API tìm kiếm vẫn là một.
2. Chọn chủ đề, tải thêm lịch, mở một lịch ở phần mới và bấm Back. Tải thêm lần nữa phải dùng đúng cursor kế tiếp. Trên Concert Hub và lịch concert, sửa từ khóa trước khi mở chi tiết rồi quay về trang trước.
3. Ở 320×568, 390×844, 768×1024 và 1440×900, kiểm tra tiêu đề dài, khung chờ, trường hợp thiếu giá, cảnh báo vé và chiều rộng trang. Di chuột, kéo ngang, chạm, hủy vuốt, nhấn phím mũi tên và Escape. Đổi tùy chọn giảm chuyển động khi hộp thoại đang mở.

Bài kiểm thử nằm trong `tests/ui/discovery.spec.ts`. Dữ liệu sự kiện mô phỏng chỉ được đưa vào bằng Playwright. Kiểm tra bố cục và thao tác cảm ứng trên Chromium giả lập, chưa kiểm tra trên thiết bị vật lý.

## Môi trường và kết quả

Node 24.24.0, Playwright 1.66.1. Dùng `PLAYWRIGHT_CHROMIUM_EXECUTABLE` trỏ tới Chromium 158 trong thư mục kiểm thử riêng vì thiếu Chromium hệ thống và CDN của Playwright không khả dụng. Không cần thay đổi cấu hình CI.

| Kiểm tra | Kết quả |
| --- | --- |
| `npm run lint` | Đạt |
| `npm run typecheck` | Đạt |
| `npm run build` | Đạt |
| `npm test` | 29/29 bài UI đạt |
| Unit và integration theo EventLink CI | 272 đạt, 0 lỗi. Bỏ qua 12 bài cần Neon cô lập. Tổng này đã gồm 29 bài UI. |
| `npm run test:e2e -- --workers=2` | 82/82 đạt, gồm 7 bài hồi quy mới |
| `git diff --cached --check` | Đạt |

Để chạy riêng các luồng vừa sửa, dùng `npm run test:e2e -- discovery.spec.ts` sau khi build. Lệnh kiểm thử unit và integration đầy đủ nằm trong `.github/workflows/eventlink-ci.yml`.

Bàn giao qua PR vào `main`. Không tự merge hoặc triển khai production.

## Kiểm tra bổ sung sau lượt CI đầu

CI phát hiện thỉnh thoảng lần chạm ngay sau khi vuốt chưa lật vé trở lại. Cùng kịch bản lỗi 1/5 lần khi chạy lặp cục bộ. Đã cố định vùng nhận chạm ở nút bao ngoài, xử lý chạm tại `pointerup` và bỏ qua sự kiện click tổng hợp trùng lặp. Giữ nguyên các bước và điều kiện của bài kiểm thử. Sau sửa, 6/6 lần chạy lặp đạt.
