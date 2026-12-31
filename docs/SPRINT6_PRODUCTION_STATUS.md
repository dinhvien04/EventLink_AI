# Trạng thái production Sprint 6

Mốc kiểm tra trước phát hành ngày 31/12/2026. Main 35c1466f73b8ab8233d8ec029c74a62923084436. Xem [biên bản phát hành #78](https://github.com/dinhvien04/EventLink_AI/pull/78) để lấy SHA sau merge, URL deployment, CI và smoke thực tế. Không suy SHA production từ head PR.

## Neon và map

POST /api/catalog/map trả 503 trước phát hành. Cờ EVENTLINK_CATALOG_MAP_ENABLED vắng mặt và bảng workspace_catalog_locations cũng chưa tồn tại. Catalog độc lập vẫn có 66 lịch hiển thị trong 69 dòng. 0010 phục vụ discovery, không phải điều kiện của map.

Sau phê duyệt riêng, chạy transaction 0009 trên main/neondb với lock_timeout 3s, index workspace_locations_bbox hợp lệ. eventlink_runtime được SELECT 8 cột, không đọc permission_ref, không ghi bảng này. Kiểm tra lại ID, URL lịch, giờ, địa điểm và hạn ngay khi INSERT ON CONFLICT DO NOTHING. Đúng 2 dòng được thêm, 69 lịch giữ nguyên.

| Địa điểm | Điểm đại diện và nguồn | Hết hạn theo giờ Việt Nam |
|---|---|---|
| Sân vận động Mỹ Đình | [Wikidata P625 rev 2588328394](https://www.wikidata.org/wiki/Special:EntityData/Q1150956.json), CC0, 21.020556 / 105.763806 | 00:00 03/01/2027 |
| Sân bay Vân Đồn | [OurAirports VVVD](https://ourairports.com/airports/VVVD/), Public Domain, 21.120693 / 107.415390 | 00:00 07/02/2027 |

Đối chiếu giờ và nơi với [lịch concert](https://bvhttdl.gov.vn/mo-rong-trai-nghiem-voi-mo-hinh-festival-concert-quy-mo-lon-20260228171222487.htm) và [lịch đón khách](https://bvhttdl.gov.vn/thanh-pho-quang-ninh-to-chuc-chuoi-hoat-dong-quy-mo-lon-chao-nam-moi-2027-va-tet-dinh-mui-20260228171222475.htm). Hạn điểm không phải giờ kết thúc chương trình. Không dùng làm chỉ dẫn cổng vào.

Preview #78 dùng tài khoản chỉ đọc Neon cô lập, giới hạn nhánh, hết hạn 07:00 ICT 02/01/2027. Chỉ bật map production khi Preview đủ hai điểm, CI và merge đúng SHA. Kiểm tra riêng mapReady, dữ liệu, cursor và địa điểm trên giao diện sau triển khai. Nếu lỗi, tắt cờ, triển khai lại, giữ catalog và dữ liệu. Có thể thu hồi riêng quyền tám cột theo [runbook](SPRINT6_MAP_ACTIVATION.md). Không thay secret production, không chạy 0010, không bật cron.
