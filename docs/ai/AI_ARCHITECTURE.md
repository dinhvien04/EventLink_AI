# Trợ lý sự kiện

[Concierge](../../src/lib/concierge-runtime.ts) phân tích câu hỏi với [bộ tách ý định](../../src/lib/concierge.ts), lưu lựa chọn trong ngữ cảnh và gọi chi tiết theo ID cho câu hỏi tiếp nối. Khi hỏi “Cái đầu tiên diễn ở đâu?”, dùng thứ tự danh sách đã hiển thị.

- [Bộ chọn](../../src/lib/concierge-actions.ts) kiểm lại thời gian, địa danh và ngân sách nhóm. Lịch từ báo chí được duyệt chỉ có giá trị cho thông tin đã đối chiếu.
- Vé đứng cần bằng chứng hạng vé phù hợp và còn mới từ nguồn được phép. Không suy giá từ hạng ngồi. Thiếu giá không đồng nghĩa miễn phí.
- [Controller](../../src/server/ai/controller.ts) kiểm tra origin, phiên, thời hạn và quota trước inference. [Workers AI](../../src/server/ai/workers-ai.ts) chỉ chạy phía server. Phản hồi hiện là JSON.
- Khi model không sẵn sàng, giữ kết quả catalog hợp lệ. Khi không có lịch phù hợp và fallback lỗi, hiển thị trạng thái lỗi cùng lựa chọn tìm trực tiếp.

Kiểm tra bằng [fixture hội thoại](../../tests/ui/concierge-runtime.test.ts) và [ca ngân sách](../../tests/ui/sprint6-concierge.test.ts). Xem [tìm kiếm](SEARCH_ENGINE.md).

Hướng dẫn có nguồn và trạng thái kiểm định nằm trong [bàn giao RAG V2](HANDOFF.md).
