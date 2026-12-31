# Sprint 5 · Agent D

Nhánh `feat/sprint5-ai-concierge` từ #62 `f2f048ad317563bc02a88b869b30dfbc05533161`. Giữ nguyên schema, quota, model và CSS toàn cục.

Mốc 1 hoàn thành xử lý câu hỏi có dấu, không dấu, bí danh thành phố, khoảng ngày UTC+7, ngân sách, số người và câu hỏi tiếp nối. Chỉ truyền ngữ cảnh trong phiên. Đã chạy npm ci và 33 ca parser. Chưa nối UI ở mốc này. Tiếp theo là so sánh, kế hoạch, quyền riêng tư và kiểm thử tích hợp.

Mốc 2 · [Draft #68](https://github.com/dinhvien04/EventLink_AI/pull/68). Mốc parser ad2ba16. Đã thêm kiểm tra nguồn, giá theo số người, khoảng cách với cặp tọa độ có nguồn, trùng lịch và dự toán theo cận trên của hạng vé. Thử 58 ca mới, npm test 96 đạt. Typecheck đạt sau khi bổ sung locale bắt buộc. Đang nối với hội thoại và Planner. Giữ kiểm tra hồ sơ nguồn của #62 khi tích hợp #66.

## Mốc tích hợp và kiểm tra trước review

- [PR #68](https://github.com/dinhvien04/EventLink_AI/pull/68) phụ thuộc `feat/v4-ai-personalization` (#62) tại SHA nêu trên. Phần thuật toán ở `89e7bff`, tích hợp UI ở `5ea6584d03b375de9ece366381639c7034fb7e6e`. Xem [commit mới nhất](https://github.com/dinhvien04/EventLink_AI/commits/feat/sprint5-ai-concierge) và SHA chốt trong mô tả PR. Đã thử ghép ba chiều recommendations.ts với #66 ở 62e91d3c mà không gặp conflict văn bản. Principal giữ chuẩn hóa địa danh khi tích hợp.
- Hiểu câu tiếp nối VI/EN, giới hạn 20 lượt trong bộ nhớ, xóa và hủy request đang chạy. Hỏi lại theo số thứ tự sẽ đọc chi tiết bằng ID. So sánh 2–5 lịch, chỉ hiển thị giá đủ bằng chứng. Nhận biết yêu cầu khu đứng, tiếp cận, nhóm, ngân sách, thời gian Việt Nam và trùng lịch. Loại suất hoãn cả khi trạng thái ở cuối tên, không xếp lịch đã bắt đầu, lọc lại chủ đề công nghệ khi nhận kết quả từ model. Sửa nhận diện nhầm “follow up” là thao tác ghi.
- Dùng lại search_events và luồng Workers AI phía server cho hỏi đáp, phím tắt và bổ sung khi cần. Thẻ cá nhân hóa ưu tiên catalog, tối đa 4 trang x 20, dừng khi đủ 5 kết quả. Hội thoại có bộ lọc sử dụng catalog trước, chỉ gọi bổ sung nếu không có kết quả phù hợp và không vướng điều kiện riêng tư. Giới hạn chờ mỗi trang 5 giây, lời gọi chat 15 giây. Không tăng quota hoặc đổi model.
- Điều phối đọc chi tiết, so sánh, gợi ý, lịch, dự toán và xung đột ở client. Đây là logic xác định trong ứng dụng, không cấp thêm quyền gọi hàm cho model. Chỉ đọc tối đa 5 lịch đang theo dõi khi bấm đồng ý. Không đưa lịch theo dõi vào lịch sử gửi cho model. Thao tác ghi vẫn cần luồng xác nhận và kiểm tra server hiện tại.
- Đổi tối thiểu trang và component Planner để nhận bản nháp chi phí nhóm trong bộ nhớ tối đa 60 giây, dùng một lần với ID sự kiện đầu tiên. Người dùng bấm điền dự toán trước khi dùng. Không lưu giá vào URL. Đi lại và ăn uống do người dùng ước tính, thiếu dữ liệu thì không kết luận tổng. Dọn bản nháp khi xóa workspace.
- File thay đổi trong src/lib gồm concierge.ts, concierge-actions.ts, concierge-runtime.ts, recommendations.ts, trip-draft.ts. UI gồm src/components/{assistant,concierge-panel,planner,workspace-privacy}.tsx, concierge.module.css và src/app/planner/page.tsx. Test trong tests/ui gồm concierge*.test.ts, concierge.spec.ts và personalization.spec.ts. Không thay global CSS, homepage, database, API hoặc thư viện.

### Kết quả và giới hạn

- PASS Node 24.24.0, npm ci, lint, typecheck, npm test 112/112 (gồm 74 ca Concierge), bộ regression CI 355 đạt, build, Playwright 81/81 và git diff --check. Hai kịch bản Concierge trên Chromium 375px mất 735 ms và 1,1 giây với mock, gồm kiểm tra tràn ngang và Axe cho phần hội thoại. Đây là thời gian chạy test, không phải độ trễ Workers AI. Có mô phỏng 429, 503, 504, dữ liệu không tin cậy và từ chối ghi.
- SKIPPED 12 ca Neon cần môi trường cô lập. Không đo inference thực, chưa xác nhận dữ liệu nhánh Neon, Safari hay thiết bị thật. GitHub Actions chỉ tự chạy khi PR hướng main. Với PR phụ thuộc, dùng workflow_dispatch hoặc chạy lại trên nhánh tích hợp. Vercel Preview tại 5ea6584 trả HTTP 200 cho /assistant. Xem trạng thái Preview mới nhất ở PR.
- “Gần” so theo tên địa điểm. Khoảng cách là đường thẳng giữa hai địa điểm khi có đủ tọa độ, nguồn và thời điểm xác minh. Cần phối hợp Agent B/C để xác nhận contract tọa độ thực. Không tự định vị, suy đoán tuyến đường, mức giá chưa biết hoặc còn vé.
- Tiếp tục bằng kiểm tra lại #62 và #66, chạy bộ CI sau khi tích hợp, thử catalog cô lập với AI bật và tắt, xác minh quyền đọc Watchlist. Chờ Principal duyệt. Rollback bằng đóng PR hoặc revert nhóm commit Sprint 5 của Agent D qua PR, giữ nguyên #62. Không cần migration.
