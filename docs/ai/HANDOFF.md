# Bàn giao RAG V2 · 01/01/2027

[PR #85](https://github.com/dinhvien04/EventLink_AI/pull/85) trên feat/eventlink-ai-rag-v2. Bản Principal đã xem là eee6d8c. Mốc mã sau sửa [c956ed7](https://github.com/dinhvien04/EventLink_AI/commit/c956ed7e2b391fe97f5b3d60b1a29183814200e6). Kiểm tra Actions và Vercel trên SHA mới nhất của PR, kể cả commit tài liệu.

## Vòng sửa sau 688e891 · ngân sách và hạng vé

Cả hai lỗi được tái hiện bằng test trước khi sửa. Trên 688e891, bỏ miễn phí làm lọt vé 500.000 và 900.000 đồng. Lọc vé đứng trên nhiều kết quả lại đòi chọn số.

- Bộ lọc miễn phí và trần tiền dùng hai trường riêng. “Dưới 500k” giữ 499.999 đồng cả khi bật và bỏ miễn phí. Nếu đi hai người, giới hạn một vé là 249.999 đồng. Sửa ngân sách không làm mất các trường địa điểm, ngày, thể loại, nhóm hay tiếp cận.
- Lọc hạng vé trên danh sách đang xem dùng dữ liệu trong phiên. Giữ tập kết quả gốc để đổi hạng hoặc bỏ lọc, kể cả khi không còn kết quả phù hợp. Số thứ tự tính theo danh sách đang hiển thị. Đổi tỉnh hoặc reset không tái sử dụng tập cũ.
- Vé đứng và ngồi dựa vào seatingType. VIP và GA dựa vào tên hạng, không suy ra tư thế từ GA. Kiểm tra giá, nguồn và hạn xác minh trên cùng một vé. Chỉ khi hỏi một suất cụ thể mới gọi chi tiết. Kết quả lọc không xác nhận tồn vé và không bao phủ những trang chưa tải.

Bổ sung 35 test Node trong [review85.test.ts](../../tests/ai/review85.test.ts) và hai ca trình duyệt trong [concierge.spec.ts](../../tests/ui/concierge.spec.ts). Các ca này dùng catalog tổng hợp và kiểm tra trực tiếp tham số request, thẻ kết quả, thứ tự và API chi tiết. Chạy lại bằng Node 24 sau khi cài phụ thuộc.

~~~sh
node --experimental-strip-types --test tests/ai/review85.test.ts tests/ui/*concierge*.test.ts
npm run build
npm run test:e2e -- tests/ui/concierge.spec.ts
~~~

Đối chiếu kết quả toàn bộ với [Checks của PR #85](https://github.com/dinhvien04/EventLink_AI/pull/85/checks) trên đúng HEAD. Không đổi RAG, dữ liệu thật hay cấu hình triển khai trong vòng này.

## Thay đổi sau yêu cầu sửa eee6d8c

- f01d50c tái hiện và xử lý ba lỗi P0. OCP có tỉnh tìm ngay. Nếu còn thiếu tỉnh, lưu địa điểm, tối nay, thể loại và giá trước khi hỏi. Gửi xe có tên, nơi và ngày thì tra catalog, giữ câu trả lời chưa xác minh khi thiếu chứng cứ.
- 0bfab9d giữ trạng thái truy vấn, tham chiếu, nhóm và reset. c956ed7 tách context của lượt model khỏi lịch sử riêng của panel. Hỗ trợ chọn số sau khi hỏi lại, tính khoảng tiền vé và đối chiếu ngày của sự kiện.
- 286c657 thêm xếp hạng từ vựng, viết lại câu tiếp và cache hữu hạn. 65a86dd thêm kiểm tra ngoại tuyến bốn định dạng và bộ đo. Chỉ sáu mục công khai có trong ứng dụng. Không dùng hội thoại mẫu làm dữ liệu sự kiện.
- Đã thử migration 0012 trên database development tách biệt, pgvector 1.024 chiều, rollback, quyền đọc và đồng bộ tăng dần. Đã thử BGE-M3 bằng phản hồi tổng hợp, chưa gọi nhà cung cấp thật. Không đổi secrets, feature flags, cron, production hay main.

## Cách kiểm tra lại

Dùng Node 24. Các lệnh và kết quả ở [đánh giá](EVALUATION_REPORT.md). Xem [kiến trúc](RAG_ARCHITECTURE.md), [kiểm định](DATASET_AUDIT.md) và [quy trình nhập, biến môi trường và rollback](IMPORT_PIPELINE.md). Không đưa nguồn riêng vào Git.

Principal đã xác nhận ba lỗi P0 cũ. Cần duyệt lại hai hội thoại về bỏ miễn phí và lọc hạng vé trên Preview. Trước khi mở tính năng, xác nhận catalog trên Preview có dữ liệu được phép, kiểm tra quota, độ trễ và chi phí BGE-M3 thật, chấm câu độc lập và kiểm tra nguồn cho từng bài mới. Chủ dữ liệu xử lý hàng chờ riêng. Không sử dụng kết quả tổng hợp để suy ra chất lượng thực tế.
