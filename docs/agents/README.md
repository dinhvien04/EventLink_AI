# Bàn giao theo vai trò

[Principal](PRINCIPAL.md) · [Tech Lead 2](TECH_LEAD_2.md) · [A](AGENT_A.md) · [B](AGENT_B.md) · [C](AGENT_C.md) · [D](AGENT_D.md)

1. Đọc [PROJECT_STATUS](../PROJECT_STATUS.md) để biết SHA và thời điểm kiểm tra.
2. Đọc [TASK_BOARD](TASK_BOARD.md) để biết việc đã nhận và phụ thuộc.
3. Mở file vai trò của mình. Một vai trò chỉ duy trì một file chính.
4. Chạy `git fetch origin main --prune`, kiểm tra `git status -sb`, so sánh HEAD với origin/main trước khi chọn base.
5. Kiểm tra [PR](https://github.com/dinhvien04/EventLink_AI/pulls), nhánh từ xa và [Issues](https://github.com/dinhvien04/EventLink_AI/issues). Xác minh head trước khi sửa.
6. So khớp diff và commit đã tích hợp. Không làm lại nhiệm vụ đã xong hoặc sửa chéo khi chưa thống nhất.
7. Cập nhật file của mình và dòng liên quan trong bảng việc sau mỗi mốc. Phân biệt kết quả mình chạy với báo cáo từ PR khác.
8. Khi hạn mức sắp hết, ghi việc còn dở, test lỗi hoặc bỏ qua và lệnh kế tiếp, commit phần đã kiểm tra, push nhánh rồi đối chiếu SHA từ xa.
9. Không tạo bản bàn giao theo ngày. Giữ lịch sử trong Git, lưu biên bản quan trọng khi kết thúc sprint.
10. Không ghi secret, token, chuỗi kết nối, cookie hoặc URL truy cập tạm. Không tự thay quyền production.

## Cách đọc

Branch và SHA của phần đã xong là dấu mốc đối chiếu, không ngụ ý agent đang làm việc hoặc branch còn tồn tại. Files owned là phạm vi phối hợp. Xác nhận lại với Principal nếu chồng chéo. Khi nhận việc, giữ đủ 14 trường như [mẫu của A](AGENT_A.md), ghi rõ mục chưa xác minh và ngày cập nhật theo giờ Việt Nam.
