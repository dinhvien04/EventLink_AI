# Trạng thái EventLink AI

**Sprint 7.5 · Tài liệu và quản lý dự án** · Cập nhật 31/12/2026, giờ Việt Nam (UTC+7). Đây là bản chụp khi kiểm tra, không tự đồng bộ với production.

| Thành phần | Bằng chứng | Diễn giải |
|---|---|---|
| Bản phát hành xác minh | [#82](https://github.com/dinhvien04/EventLink_AI/pull/82) · [1230b88c8c6d9c5e22e139330fc63e41afaa80ee](https://github.com/dinhvien04/EventLink_AI/commit/1230b88c8c6d9c5e22e139330fc63e41afaa80ee) | Sprint 7 gồm #80 và #81. `0.1.0` là giá trị trong [package.json](../package.json), không dùng làm tag phát hành. |
| [Production](https://eventlink-ai.vercel.app) | Vercel READY · `dpl_96BbbPZxVWjnSWZquT9SjXt364AL` | Đã khớp alias và SHA #82 lúc kiểm tra 19:31. |
| GitHub Actions | [Run 52962236662](https://github.com/dinhvien04/EventLink_AI/actions/runs/52962236662) thành công | Head tích hợp `c623ab4`. Không thấy run riêng cho SHA merge khi tra cứu. |
| Kiểm thử | [Quy trình](testing/TESTING_GUIDE.md) | Chạy lại local sau đổi đường dẫn, 445 Node đạt, 12 Neon opt-in bỏ qua, 125/125 Playwright đạt. |
| Catalog và bản đồ | Đọc API công khai 19:32:34 ngày 31/12 | 66 ID duy nhất sau phân trang. POST bbox toàn quốc HTTP 200, 2 điểm có nguồn khớp catalog, sân Mỹ Đình và sân bay Vân Đồn. Số lượng thay đổi theo vòng đời. |
| Neon | [Phê duyệt catalog](archive/discovery/PRINCIPAL_CATALOG_PRODUCTION_ACTIVATION_2026-12-29.md) · [0009](archive/sprint-06/SPRINT6_PRODUCTION_STATUS.md) | 69 lịch trong 7 batch đã phát hành. Không truy vấn trực tiếp DB trong đợt này. 0010 chưa có xác nhận production. |
| Quyền dữ liệu | [Báo cáo gốc](data/sprint7/review.json) tái tạo đúng từng byte tại mốc 13:30 ngày 31/12 | 166 HOLD gồm 132 thiếu quyền, 32 chưa xác minh và 2 thiếu mốc thời gian. 0 READY_IMPORT. |
| AI | [Cơ chế xử lý](ai/AI_ARCHITECTURE.md) | Trợ lý tra catalog, hiểu ngữ cảnh và giới hạn ngân sách. Chưa xác minh inference live trong sprint tài liệu. |
| Cron | Tắt theo bàn giao Sprint 7 | Chưa kiểm tra lại ENV hay lịch chạy trực tiếp. Không tự kích hoạt. |

## Đã có và đang xét

Đã có tìm kiếm tiếng Việt, lịch và chi tiết từng suất, ghim có nguồn, watchlist, dự toán nhóm, trợ lý và giao diện V4. Đợt 7.5 chuẩn hóa tài liệu và kiểm tra liên kết offline. [#83](https://github.com/dinhvien04/EventLink_AI/pull/83) đề xuất dùng chung địa điểm và nghệ sĩ. Chưa đưa schema đề xuất vào baseline.

## Rủi ro và nợ kỹ thuật

| Mức | Tình trạng tại mốc rà | Bước tiếp |
|---|---|---|
| P0 | Không tái hiện map 503. Các issue cũ #2–4 vẫn mở, chưa có bằng chứng chúng đều là lỗi hiện hành. | Đối chiếu từng tiêu chí với bản phát hành trước khi đóng. |
| P1 | Hạn quyền và độ phủ thấp. Hai ghim lần lượt hết hạn đầu 03/01 và 07/02/2027 giờ Việt Nam. | Duyệt chứng cứ theo [#70](https://github.com/dinhvien04/EventLink_AI/issues/70), kiểm tra fallback khi hết điểm. |
| P1 | Chưa xác minh live AI, quyền runtime và luồng nâng schema trong 7.5. | Kiểm thử cô lập và rà quyền trước mọi thay đổi liên quan. |
| P2 | Lịch cá nhân cần đọc chi tiết nhiều lần, trạng thái vé đứng thiếu chứng cứ có thông báo chung. | Xem xét bổ sung thời gian vào WatchRecord, cải thiện câu trả lời an toàn. |

[Việc kế tiếp và người phụ trách](agents/TASK_BOARD.md) · [Bàn giao](agents/README.md) · [Quyết định cần Principal](ROADMAP.md)
