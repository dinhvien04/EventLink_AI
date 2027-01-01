# Dữ liệu và bằng chứng

| Tập dữ liệu | Cách sử dụng |
|---|---|
| [Vòng 1](research/nationwide-research-2026-12-29/) | [34 tỉnh và địa danh](research/nationwide-research-2026-12-29/province-map.json), [hồ sơ](research/nationwide-research-2026-12-29/results/), [release 01–03](research/nationwide-research-2026-12-29/release/) |
| [Vòng 2](research/nationwide-research-round2/) | [Quyết định](research/nationwide-research-round2/decisions.csv), [duyệt](research/nationwide-research-round2/PRINCIPAL_REVIEW.md), [release 04–07](research/nationwide-research-round2/release/) |
| [Nguồn Việt Nam](source-review/README.md) | Điều kiện thu thập và [manifest](source-review/vietnam-2026-12-29.json) |
| [Sprint 5](sprint5/) | 124 hồ sơ ban đầu và các tọa độ đề xuất |
| [Sprint 6](sprint6/) | [HOLD](sprint6/hold.json), [42 concert](sprint6/concerts.json), [hàng đợi](sprint6/ready-import.json), [điểm](sprint6/venues-verified.json), [OSM](sprint6/venues-osm.json), [thiếu tọa độ](sprint6/venues-pending.json) |
| [Sprint 7](sprint7/review.json) | Ảnh chụp kết quả duyệt, tái tạo theo [hướng dẫn](../testing/TESTING_GUIDE.md) |
| [Sprint 8](sprint8/offline.json) | [Đối chiếu 166 HOLD và 7 batch phát hành](../agents/SPRINT8_HANDOFF.md), chỉ chạy offline |

**Phân biệt batch 04.** [Pending vòng 1](research/nationwide-research-2026-12-29/pending/batch-04/) và batch 04 đã phát hành của vòng 2 là hai hồ sơ riêng. Luôn đọc sources.json cùng thư mục. Không dùng glob toàn bộ nghiên cứu làm đầu vào nhập.

## Đường dẫn từ Sprint 7.5

- Hai thư mục `nationwide-research-*` chuyển từ gốc tài liệu vào [research](research/). Giữ release, pending, nguồn và biên bản cạnh nhau để đường dẫn tương đối giữa các vòng còn đúng.
- `source-review` chuyển vào [data/source-review](source-review/). Công cụ nhập production nhận đường dẫn do người vận hành cấp. Cần cập nhật đường dẫn bên ngoài trước khi sử dụng.
- Giữ nguyên sprint5, sprint6 và sprint7. Trường `input` của hold.json ghim hồ sơ gốc, các báo cáo và test đọc trực tiếp các đường dẫn này. Không sửa JSON để đổi tên thư mục.

Đọc [quyền dữ liệu](../security/DATA_PERMISSIONS.md) trước khi duyệt. Một file có chữ verified vẫn có thể đang chờ quyết định.
