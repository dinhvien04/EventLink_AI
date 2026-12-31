# Vercel · Kiểm tra một bản phát hành

1. Đọc [trạng thái](../PROJECT_STATUS.md). So sánh base, head và kết quả [Actions](https://github.com/dinhvien04/EventLink_AI/actions) đúng commit. Với Preview, dùng URL bất biến của deployment.
2. Kiểm tra project, target, branch và SHA. Preview cần [Neon cô lập](NEON.md) nếu thử dữ liệu. Kiểm tra phạm vi của biến theo nhánh. Không sao chép secret production.
3. Dùng [smoke](../testing/REGRESSION.md). Phân biệt SSO, lỗi dịch vụ, catalog rỗng và nội dung hợp lệ. READY chỉ phản ánh build và deployment.
4. Sau khi Principal phát hành, khớp SHA merge với alias [production](https://eventlink-ai.vercel.app), kiểm tra lại catalog, concert, chi tiết và map.

Các cờ server độc lập gồm `EVENTLINK_CATALOG_DB_FIRST_ENABLED`, `EVENTLINK_CATALOG_MAP_ENABLED`, `EVENTLINK_VN_DISCOVERY_ENABLED` và `WATCH_CRON_ENABLED`. Đối chiếu [mẫu](../../.env.example) và code từng route. Đổi cờ cần phê duyệt riêng và deployment mới. Không bật thu thập chỉ để khắc phục lỗi đọc. [Rollback](ROLLBACK.md).
