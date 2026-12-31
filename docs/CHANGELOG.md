# Lịch sử phát hành

Mốc theo ngày merge trên GitHub, giờ Việt Nam. Chỉ liệt kê thay đổi có bằng chứng. [Trạng thái production](PROJECT_STATUS.md) ghi bản đang xác minh.

## Chưa phát hành · Sprint 7.5

- **Added** · Chỉ mục tài liệu, bàn giao theo vai trò và `npm run docs:check`.
- **Changed** · Lưu hồ sơ sprint trong [archive](archive/), di chuyển nghiên cứu và đánh giá nguồn dưới [data](data/README.md).
- **Breaking changes** · Công cụ ngoài repo dùng đường dẫn nghiên cứu cũ phải đổi theo [bảng chuyển đường dẫn](data/README.md). Không thay API hoặc schema runtime.

## Quan hệ catalog · 31/12/2026

[#83](https://github.com/dinhvien04/EventLink_AI/pull/83) · [872e071](https://github.com/dinhvien04/EventLink_AI/commit/872e0715fbb4977a6c89ce78885bc4441107a0a6)

- **Added** · [0011 tùy chọn](architecture/CATALOG_RELATIONS.md) liên kết chương trình, suất, địa điểm và nghệ sĩ. Giữ ID cho vé và watchlist.
- **Security** · Mỗi suất cần quyền điểm riêng. Chế độ mới mặc định tắt.

## Sprint 7 · 31/12/2026

[#82](https://github.com/dinhvien04/EventLink_AI/pull/82) · [1230b88](https://github.com/dinhvien04/EventLink_AI/commit/1230b88c8c6d9c5e22e139330fc63e41afaa80ee)

- **Added** · [#80](https://github.com/dinhvien04/EventLink_AI/pull/80) kiểm duyệt HOLD và dry-run discovery. [#81](https://github.com/dinhvien04/EventLink_AI/pull/81) bổ sung trải nghiệm khám phá, bản đồ và dự toán.
- **Changed** · Xếp hạng truy vấn tiếng Việt trước phân trang, phân biệt từng suất và xử lý vòng đời.
- **Fixed** · Giữ vị trí cuộn khi đổi chủ đề và quay lại từ chi tiết.
- **Security** · GPS theo thao tác và tính khoảng cách tại thiết bị. Giá thiếu bằng chứng vẫn để chưa rõ.

## Sprint 6 · 31/12/2026

[#78](https://github.com/dinhvien04/EventLink_AI/pull/78) · [2675811](https://github.com/dinhvien04/EventLink_AI/commit/26758114d178c97bd702b1954c59d387ff92c198)

- **Added** · Kiểm tra Preview, đối soát lịch và đọc lớp địa điểm.
- **Fixed** · Phục hồi map 503 sau khi duyệt 0009, hai tọa độ và cờ riêng. Xử lý bbox sát biên.
- **Security** · Chỉ cho runtime đọc tám cột tọa độ, không cấp quyền ghi bảng này.

[#79](https://github.com/dinhvien04/EventLink_AI/pull/79) · [f9ed072](https://github.com/dinhvien04/EventLink_AI/commit/f9ed07282f0f891f9ecd8bb2ae8f82b949984110) thêm banner README có chế độ giảm chuyển động. [Hồ sơ các vòng trước](archive/) giữ nguyên bối cảnh phê duyệt.
