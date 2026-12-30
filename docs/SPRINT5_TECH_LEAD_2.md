# Sprint 5 · Tech Lead 2

Nhánh `feat/sprint5-design-system` từ main `f9e3580a385d9f0a074b787d6348f0e400d7e460`, sau #59. Không tích hợp riêng PR #60–62.

Mốc 1 hoàn thành nhóm lịch theo ngày, tuần từ thứ Hai và tháng theo ngày Việt Nam trên trang hiện tại. Mốc mở bán vẫn qua calendarTime. Concert gần nhất lấy từ tập đã lọc với bằng chứng định danh của nhà tổ chức hoặc bên bán. Không thay đổi dữ liệu, giá hay API. Bộ lọc giá vẫn chỉ áp dụng cho trang đã tải.

Đã chạy npm ci, 2 kiểm thử ngày tháng, typecheck và ESLint phần thay đổi. Còn kiểm tra giao diện toàn hệ thống, mobile, chuyển động, CI và Preview. Lưu ý xung đột khi tích hợp #61 trong concert-hub.tsx. Giữ cơ chế khôi phục của Agent B.

## Mốc giao diện · [PR #65](https://github.com/dinhvien04/EventLink_AI/pull/65)

Commit Concert Hub `8c1432a`. SHA mới nhất lấy ở [đầu nhánh](https://github.com/dinhvien04/EventLink_AI/commits/feat/sprint5-design-system). Thay đổi trong src/lib/program.ts, concert-hub.tsx, program.module.css, stage.tsx và module, cinematic-concert-hero.module.css, shell, common, feedback, watchlist, impact, globals.css, styles/system.css, styles/eventlink.css, app/error.tsx, app/not-found.tsx và tests/ui/{concerts.spec,program.test,system.spec}.ts.

- Dùng lại hình và font sẵn có. Ba cảnh chỉ tải ảnh đã mở. Hiệu ứng ánh sáng theo con trỏ giảm số hạt và giới hạn khoảng 30 khung hình/giây cho thiết bị yếu. Có tạm dừng, tiết kiệm dữ liệu, giảm chuyển động. Chuyển poster/video chỉ ở trang preview cũ. Trang chủ không phát video hay âm thanh.
- Đồng bộ giao diện tối, trường nhập, thẻ, menu, hộp thoại, tooltip bàn phím, phản hồi trạng thái, skeleton, trang lỗi và 404. Gỡ nhóm CSS sidebar không còn tham chiếu. Không thay logic planner, AI hoặc hợp đồng dữ liệu. Không thêm dependency.
- Kiểm tra 3 chiều bằng git merge-file với các file dùng chung của #66 tại 62e91d3c. Đã tách liên kết footer khỏi đoạn xử lý quyền riêng tư để giữ thay đổi của #61. Không có conflict văn bản tại common, shell và concert-hub. Principal kiểm tra lại khi ghép bản mới.
- Node 24, npm ci, lint, typecheck, npm test 31/31, build, regression 274 đạt và 12 Neon bỏ qua, Playwright 77/77. 404 ban đầu chỉ hiện mã số, đã sửa và kiểm thử lại bằng tiếng Việt và tiếng Anh. Đã kiểm tra thêm 7 trang ở 320/375/390/768/1024/1440/1920, hai ngôn ngữ, không phát hiện tràn ngang. Axe không báo lỗi WCAG 2.0/2.1 A và AA ở các trạng thái desktop được quét. Ảnh lưu ngoài repo dùng dữ liệu từ catalog-batch-01.json, chưa kiểm thử thiết bị thật.
- Lighthouse cục bộ trên trang chủ thiếu cấu hình DB đạt 100 hiệu năng và 100 trợ năng, LCP 0,9 giây, CLS 0,002. Lần đo ghi nhận 11 request script, 193199 byte truyền. Chưa phải số liệu thực địa với danh mục đầy đủ. Không đo INP thực địa.
- Theo dõi CI và Preview ngay trong PR. Principal kiểm tra nguồn ảnh kế thừa, dữ liệu Preview cô lập của C, điều hướng trở về với B và Safari trước phát hành. Chưa chạm production. Hoàn tác bằng đóng PR hoặc revert các commit giao diện qua PR mới.
