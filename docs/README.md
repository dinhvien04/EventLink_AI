<a href="https://eventlink-ai.vercel.app/">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="assets/eventlink-night.svg#still">
    <img src="assets/eventlink-night.svg" width="100%" alt="EventLink AI · Khám phá sự kiện Việt Nam">
  </picture>
</a>

# EventLink AI · Tài liệu dự án

Tìm lịch có nguồn, kiểm tra địa điểm và tính chi phí cho cả chuyến đi. Trang này dẫn từ mã nguồn tới quy trình kiểm duyệt, vận hành và bàn giao.

[Website](https://eventlink-ai.vercel.app) · [GitHub](https://github.com/dinhvien04/EventLink_AI) · [Issues](https://github.com/dinhvien04/EventLink_AI/issues) · [Pull requests](https://github.com/dinhvien04/EventLink_AI/pulls) · [Actions](https://github.com/dinhvien04/EventLink_AI/actions)

**Bắt đầu** &nbsp; [Trạng thái](PROJECT_STATUS.md) · [Bảng việc](agents/TASK_BOARD.md) · [Lộ trình](ROADMAP.md) · [Thay đổi](CHANGELOG.md)

[Mục lục](#tra-cứu) · [Developer](#developer) · [AI agent](#ai-agent) · [Kiến trúc](#kiến-trúc) · [Lịch sử](#lịch-sử)

## Tra cứu

| Khi cần | Điểm bắt đầu | Đọc tiếp |
|---|---|---|
| Theo một yêu cầu từ UI đến DB | [Hệ thống](architecture/SYSTEM_OVERVIEW.md) | [Database](architecture/DATABASE.md) · [Quan hệ suất](architecture/CATALOG_RELATIONS.md) · [API](architecture/API_CONTRACT.md) |
| Giải thích một gợi ý | [Trợ lý](ai/AI_ARCHITECTURE.md) | [Tìm kiếm](ai/SEARCH_ENGINE.md) · [Quota](ai/PROVIDER_QUOTA.md) |
| Sửa giao diện | [Thiết kế](design/DESIGN_SYSTEM.md) | [Hành vi UI](design/UI_UX.md) · [Ảnh so sánh](archive/sprint-07/SPRINT7_UI_REVIEW.md) |
| Duyệt lịch hoặc tọa độ | [Dữ liệu](data/README.md) | [Quyền sử dụng](security/DATA_PERMISSIONS.md) · [Bảo mật](security/SECURITY.md) |
| Xác minh bản phát hành | [Kiểm thử](testing/TESTING_GUIDE.md) | [Hồi quy](testing/REGRESSION.md) · [Báo cáo](testing/reports/qa-production/) |
| Xử lý sự cố | [Vercel](deployment/VERCEL.md) | [Neon](deployment/NEON.md) · [Migration](deployment/MIGRATIONS.md) · [Rollback](deployment/ROLLBACK.md) |
| Đổi người phụ trách | [Quy trình bàn giao](agents/README.md) | [Principal](agents/PRINCIPAL.md) · [Tech Lead 2](agents/TECH_LEAD_2.md) |

## Developer

Từ gốc repo với Node.js 24, chạy lần lượt các lệnh sau. Mở [localhost:3000](http://localhost:3000). Có thể xem giao diện và chạy fixture khi chưa có khóa nhà cung cấp.

```sh
npm ci
npm run docs:check
npm run dev
```

Dùng [mẫu cấu hình](../.env.example) và database thử nghiệm riêng cho luồng cần lưu trữ. Đọc [bộ kiểm thử](testing/TESTING_GUIDE.md) trước khi mở PR.

## AI agent

Đọc [mốc phát hành](PROJECT_STATUS.md), [việc đang mở](agents/TASK_BOARD.md) và [file theo vai trò](agents/README.md). Fetch main, đối chiếu head PR, chủ sở hữu và phạm vi file. Tiếp tục từ mốc còn thiếu. Ghi SHA, kết quả và bước kế tiếp ngay trên file vai trò.

## Kiến trúc

```mermaid
flowchart TD
  UI[Next.js · Web] --> API[Route handlers]
  API --> Catalog[Tra cứu lịch]
  Catalog --> Neon[(Neon Postgres)]
  API --> AI[Trợ lý và công cụ]
  AI --> Catalog
  AI --> Model[Workers AI]
  AI --> Gate[Quyền nguồn và quota]
  Gate --> Providers[Tavily / Exa]
  Review[Duyệt từng suất và nguồn] --> Import[Importer có kiểm soát]
  Import --> Neon
```

Các mũi tên biểu diễn đường gọi khả dụng. Cờ môi trường, quyền và hạn mức quyết định đường nào được dùng.

## Lịch sử

[01 · Nền tảng](archive/sprint-01/) · [02 · Concert](archive/sprint-02/) · [03 · Tích hợp](archive/sprint-03/) · [04 · Thông báo](archive/sprint-04/) · [05 · V4](archive/sprint-05/) · [06 · Bản đồ](archive/sprint-06/) · [07 · Khám phá](archive/sprint-07/)

[Discovery và phê duyệt](archive/discovery/) · [V4](archive/v4/) · [Nghiên cứu](data/research/)

Các nhóm 01–03 được xếp theo chủ đề của những vòng phát triển đầu. Tài liệu lưu trữ phản ánh quyết định tại thời điểm viết. Dùng PROJECT_STATUS và bảng việc để xác định bước hiện tại.
