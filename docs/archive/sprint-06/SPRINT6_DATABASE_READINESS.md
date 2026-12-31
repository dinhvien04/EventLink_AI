# Neon và điều kiện nhập dữ liệu

Kiểm tra ngày 31/12/2026, mốc main 35c1466. Dữ liệu mang tính thời điểm. Chạy lại trước mỗi lần xét duyệt.

## Trạng thái DB

| Kiểm tra | Production chỉ đọc | Neon thử nghiệm |
| --- | --- | --- |
| Nền | 69 sự kiện, 66 còn trong cửa sổ, có bảng jobs | Nhánh schema-only sprint6-c-map-20261231, ban đầu 0 event, 0 session |
| 0009 | Thiếu workspace_catalog_locations và workspace_locations_bbox | Tạo thành công, runtime đọc được cột hiển thị, không đọc permission_ref, không INSERT |
| 0010 | Thiếu workspace_discovery_review và workspace_review_pending | Tạo thành công, runtime INSERT facts_json, không được INSERT decision hay SELECT |
| Quyền | eventlink_runtime có SELECT events, không có quyền quản trị hay tạo schema | Kiểm tra quyền theo cột. Gọi HTTP driver bằng login thử nghiệm riêng, không dùng tài khoản chủ để giả lập runtime |

Hai index có trên DB thử. Truy vấn giới hạn bbox theo E6, kiểm tra hạn trước phân trang, sắp theo khoảng cách rồi ID, lấy limit + 1. Hai điểm không đại diện hiệu năng ở tải thật. Không ép planner dùng index trên bảng nhỏ. Theo dõi chi phí sort và số 429 khi tăng số marker.

## Chạy lại với Node 24

Từ thư mục gốc. Có thể lấy ba tệp địa điểm của B và manifest của D qua git show từ SHA đã kiểm tra, đặt ngoài repo. CLI dựng SQLite trong RAM bằng 7 batch phát hành. Chỉ đọc JSON, không kết nối DB từ ENV. Không nối tệp OSM vào tệp CC0.

```sh
node --experimental-strip-types scripts/dry-run-catalog.ts
node --experimental-strip-types scripts/dry-run-catalog.ts /tmp/venues-verified.json /tmp/ready-import.json
node --experimental-strip-types scripts/dry-run-catalog.ts /tmp/venues-osm.json /tmp/ready-import.json
node --experimental-strip-types scripts/dry-run-catalog.ts /tmp/venues-pending.json /tmp/ready-import.json
node --experimental-strip-types --test tests/workspace/sprint6*.test.ts
```

Mã thoát 0 khi mọi dòng đạt, 2 khi còn dòng phải giữ lại, 1 khi không chạy được. Lưu JSON stdout cùng SHA đầu vào và thời điểm chạy. Manifest trống không chứng minh có dòng nhập thành công. Mốc 35c1466 trong fixture chỉ xác định nguồn baseline, không phải phê duyệt release mới.

### Agent B · 7fd046b

Đối chiếu 66 ID riêng biệt với 69 lịch đã phát hành. Tất cả khớp ID, venue và city ở thời điểm kiểm tra. Không dùng hai điểm Sprint 5 cộng dồn vào số liệu Sprint 6.

| Tệp | Kết quả | Xử lý |
| --- | --- | --- |
| Sprint 5 locations | 2 PENDING_REVIEW | Mỹ Đình và Vân Đồn chỉ dùng trên fixture |
| venues-verified | 2 PENDING_REVIEW, 1 ACCURACY_REVIEW | Sân Mỹ Đình và sân bay Vân Đồn chờ duyệt. Đường đua F1 có độ tin cậy vừa |
| venues-osm | 10 SOURCE_REVIEW | Giữ riêng lớp ODbL. Chưa xác nhận ghi công và điều kiện phân phối |
| venues-pending | 53 MISSING_POINT | Không thay bằng tâm tỉnh |

0 điểm được phép nhập. B đã cập nhật kinh độ và revision Wikidata của sân Mỹ Đình so với Sprint 5. Không tái dùng phê duyệt cũ. Khi chưa có giờ kết thúc, mốc chặn là đầu ngày kế tiếp ở Việt Nam, không phải giờ kết thúc suy đoán.

Hàm reviewVenues trong scripts/review-catalog-venues.ts dành cho operator và fixture. CLI luôn chạy dry-run với tập phê duyệt trống. Chỉ thử ghi trong test. Cần đối chiếu thủ công địa chỉ, nguồn, phương pháp và quyền sử dụng. Truyền danh sách thu hồi và phê duyệt độc lập ràng buộc eventId, digest của điểm và lịch, validUntil. Không tạo grant từ tệp tự khai. Digest giúp phát hiện thay đổi, không xác minh danh tính người duyệt. Mỗi điểm được ghi trong một transaction, không ghi đè điểm khác. Ghi lại kết quả và digest vào hồ sơ review riêng. Nếu mất kết nối, kiểm tra lại hàng đã lưu trước khi chạy lại cùng dữ liệu. Không tự ghi đè CONFLICT hoặc phục hồi nguồn đã thu hồi. 0009 không có cột thu hồi độc lập, xem quy trình ngừng hiển thị trong [runbook](SPRINT6_MAP_ACTIVATION.md).

### Agent D · c0e8671

- 124/124 ID trùng tập cần đối soát của Sprint 5, gồm 112 thể thao, 10 triển lãm, 2 văn hóa. 121 HOLD_SOURCE_RIGHTS và 3 HOLD_UNVERIFIED.
- ready-import.json có version 1, items rỗng. Dry-run cùng baseline 69, không thêm dòng. 42 ứng viên concert riêng có 11 HOLD_SOURCE_RIGHTS, 29 HOLD_UNVERIFIED, 2 HOLD_MISSING_DATE. Không coi trùng URL trang chủ là trùng suất.
- Khi có batch mới, dùng registry đã duyệt, nguồn event tắt đồng bộ và chứng cứ đúng quyền. CLI chỉ dùng registry release hiện hành, nguồn mới chưa được duyệt trả SOURCE_REVIEW. Chế độ insert-only kiểm tra ID trong transaction, chống thay lịch tốt bằng lịch thiếu. Giữ các suất khác giờ tách biệt. Ledger workspace_catalog_imports lưu nguồn, occurrence, event, revision, review_ref và thời điểm. Dry-run nhập lại dòng mới để xác nhận replay. Không có lệnh tự áp dụng lên production. Importer reviewed cũ vẫn cho phép cập nhật được duyệt riêng, không dùng mặc định đó cho delta chỉ thêm mới.

### Kiểm tra thêm lịch tháng 1–2

Đối chiếu thủ công ngày 31/12/2026 với các batch phát hành, các đợt nghiên cứu cũ và tập D ở trên. Chỉ chuyển liên kết để thẩm định. Không có quyền mới cho hiển thị, tự động thu thập hoặc dữ liệu vé. Không đưa các dòng này vào số lượng 42 của D.

| Lịch theo giờ Việt Nam | Đối chiếu |
| --- | --- |
| [GOM Show](https://hanoigo.hanoi.gov.vn/en/event/gom-show) 08/01 | Đã phát hành batch 04 |
| [Tăng Phúc](https://ticketbox.vn/chillpark-tam-dao-dung-cho-anh-nua-tang-phuc-26934) 01/01 và [Xuân Thì](https://ticketbox.vn/hba-nguyen-dinh-tuan-dung-26977) 12/02 | Có URL trong nghiên cứu cũ, không thêm |
| [Starlight II](https://ticketbox.vn/starlight-ii-26794) 02/01 | Đã có trong tập D |
| [Đạt G, Tam Đảo](https://ticketbox.vn/chillpark-tam-dao-ngay-mai-em-di-mat-dat-g-26963) 02/01 lúc 19:30 | HOLD_SOURCE_RIGHTS. Có truy vấn cũ, chưa thấy URL trong danh sách nguồn cũ. Cần xác thực địa điểm |
| [Memory Show, Nhà hát Hoa Phượng, Hải Phòng](https://ticketbox.vn/memory-show-valentine-inlove-quoc-thien-x-nguyen-dinh-tuan-dung-26817) 14/02 lúc 20:00 | HOLD_SOURCE_RIGHTS. Cần D xác nhận quyền và đối soát tên khác trước khi lập hồ sơ |

## Quota và thu thập tự động

Đọc search-quota.ts, auto-discovery/retrieve.ts và chạy fixture cùng kiểm thử tranh chấp thật trên Neon. Mỗi lượt giữ chỗ trong workspace_quota chung trước khi gọi mạng. Tối đa 120/ngày, 3.000/tháng UTC, chia 600 tự động và 2.400 tương tác. Tavily tối đa 1.000 trước Exa tối đa 2.000. Exa chỉ mở sau khi Tavily đạt trần hoặc có dấu từ chối tín dụng hợp lệ. Không chuyển vì thiếu key, hết ngân sách ngày, timeout, 429 tạm thời hay kết quả rỗng.

Lịch tự động còn yêu cầu quyền nguồn và EVENTLINK_AUTO_DISCOVERY_ACCOUNT_LIMITS được rà trong tháng với checkedAt, tavily, exa. Dùng mức nhỏ hơn giữa trần và phân bổ đã xác minh. Thiếu phân bổ hợp lệ thì dừng. Phân bổ thấp hơn không mở Exa sớm. Không truy cập số dư hay gọi nhà cung cấp thật. Bộ đếm nội bộ không quan sát các ứng dụng khác dùng chung tài khoản. Principal cần đối soát dashboard, dự phòng phần dùng ngoài hệ thống và giữ cron tắt tới khi có quyền và ngân sách.
