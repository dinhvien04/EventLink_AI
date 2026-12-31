# Đối soát tọa độ địa điểm · 31/12/2026

Đọc 4 trang GET công khai của catalog production vào khoảng 12:34 giờ Việt Nam. Có 66 ID duy nhất, 44 cặp tên địa điểm và thành phố. Đã đối chiếu 66/66 với ID, tên, thành phố và giờ bắt đầu trong các batch phát hành 01–07. Có 13 lịch tại 8 địa điểm vật lý xác định được điểm đại diện. Công viên Sông Hậu có hai cách ghi trong catalog nên vẫn giữ 9 cặp tên. Cả 13 bản ghi đều chờ duyệt xuất bản. Không có điểm nào được tự kích hoạt.

## Tệp bàn giao

- [venues-verified.json](../../data/sprint6/venues-verified.json) có 3 lịch dùng dữ kiện CC0 hoặc Public Domain.
- [venues-osm.json](../../data/sprint6/venues-osm.json) là lớp dữ liệu địa điểm độc lập của 10 lịch, © OpenStreetMap contributors, phát hành lớp này theo [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Giữ riêng lớp này khi review, xuất và phân phối. Chỉ dùng nếu Principal đã xác nhận điều kiện ghi công và chia sẻ dữ liệu phái sinh.
- [venues-pending.json](../../data/sprint6/venues-pending.json) chứa 53 lịch chưa đủ chứng cứ, không kèm tọa độ. Không đưa tệp này vào bộ nhập.

Mỗi dòng có tọa độ gắn đúng một eventId. Dùng latitudeE6 và longitudeE6 theo migration 0009, chia cho một triệu để có độ thập phân. Tên và thành phố phải khớp nguyên văn với DB. addressUrl đối chiếu địa chỉ, sourceUrl xác định điểm, policyUrl và permissionRef ghi điều kiện của nguồn điểm. Giờ UTC verifiedAt là lúc đối soát lô. expiresAt là hạn sử dụng nội bộ tối đa đến giờ kết thúc đã công bố hoặc đầu ngày kế tiếp ở Việt Nam nếu thiếu giờ kết thúc. Không dùng hạn này làm giờ kết thúc sự kiện.

| Địa điểm | Lịch | Vĩ độ, kinh độ | Nguồn | Tin cậy |
| --- | ---: | --- | --- | --- |
| Sân vận động Mỹ Đình | 1 | 21.020556, 105.763806 | [Q1150956](https://www.wikidata.org/wiki/Q1150956) | Cao |
| Trường đua F1 Mỹ Đình | 1 | 21.016597, 105.765736 | [Q58395249](https://www.wikidata.org/wiki/Q58395249) | Vừa, khu đường đua |
| Sân bay Vân Đồn | 1 | 21.120693, 107.415390 | [VVVD](https://ourairports.com/airports/VVVD/) | Cao |
| Rạp Xiếc Trung ương | 4 | 21.016727, 105.842420 | [OSM way 242518341](https://www.openstreetmap.org/way/242518341) | Cao |
| Trụ sở UBND TP Cần Thơ | 2 | 10.037214, 105.788407 | [OSM way 89608639](https://www.openstreetmap.org/way/89608639) | Cao |
| Công viên Sông Hậu | 2 | 10.044764, 105.793136 | [OSM way 1062498634](https://www.openstreetmap.org/way/1062498634) | Vừa, công viên dài |
| Cảng Ao Tiên | 1 | 21.080240, 107.461170 | [OSM node 13716079981](https://www.openstreetmap.org/node/13716079981) | Vừa, bến cảng |
| Cảng tàu khách quốc tế Hạ Long | 1 | 20.953275, 107.055710 | [OSM node 12759133301](https://www.openstreetmap.org/node/12759133301) | Cao |

Bảng dùng dữ liệu © OpenStreetMap contributors cho 5 địa điểm cuối theo [ODbL](https://www.openstreetmap.org/copyright). Với way khép kín, tính trọng tâm đa giác của đúng công trình hoặc công viên, kiểm tra điểm sau làm tròn vẫn nằm bên trong. Với node, giữ điểm trên bản đồ, làm tròn E6. Điểm đại diện địa điểm chỉ phục vụ định hướng. Không xác nhận lối vào, sân khấu, nhà ga, khu khán giả hay đường đi an toàn. Đối với bến cảng, sân bay và hai khu vực rộng cần kiểm tra lại trước khi hướng dẫn người dùng đến đúng cổng.

## Hai điểm Sprint 5 và quyền sử dụng

- Mỹ Đình giữ nguyên ID event_663c0797f3c4470980ef2616. Bản trước ghi 105.763889. P625 phiên bản 2588328394 của [thực thể](https://www.wikidata.org/wiki/Special:EntityData/Q1150956.json) cho 105.763806 sau làm tròn, chênh khoảng 8,6 m. Tên thay thế vẫn có Sân vận động Mỹ Đình. Không dùng vị trí sân cho trường đua gần đó. Principal chọn một bản sau khi review, tuyệt đối không nhập cả hai.
- Vân Đồn giữ nguyên ID event_65d43dc7b0317891ce24c285 và cả hai số E6. Địa chỉ theo [đơn vị vận hành](https://vandonairport.vn/lien-he/?lang=en). Dữ liệu [OurAirports](https://ourairports.com/data/) thuộc Public Domain, không bảo đảm độ chính xác. Giữ nguồn để kiểm toán.
- [Wikidata](https://www.wikidata.org/wiki/Wikidata:Licensing) áp dụng CC0 cho dữ liệu có cấu trúc. Chỉ lấy P625 và định danh. Các trang địa chỉ dùng đối chiếu sự kiện, không sao chép nội dung.
- Nếu phân phối lớp OSM, giữ ghi công rõ ràng và đường dẫn giấy phép, cung cấp dữ liệu phái sinh theo ODbL khi áp dụng. Frontend có ghi công khi dùng điểm OSM kể cả trên nền cục bộ. Không dùng [editing API](https://operations.osmfoundation.org/policies/api/) làm dịch vụ tra cứu ứng dụng. Tác vụ định kỳ cần nguồn tải xuống được phép. Không có tác vụ thu thập mới trong PR.

## Phần cần xác minh thêm

- STAGE gồm 18 lịch tại phố đi bộ hoặc sân khấu tạm, cần vị trí sân khấu theo sơ đồ của từng chương trình. Không gộp các sân khấu Bạch Đằng.
- AREA gồm 11 lịch ghi khu đô thị, khu di tích hoặc khu vực rộng, cần địa điểm tập trung.
- AMBIGUOUS gồm 6 lịch. Hồ Văn Quán chưa rõ bờ tổ chức. Cầu Nguyễn Văn Trỗi gần cầu Trần Thị Lý, chưa xác nhận điểm xem pháo hoa. Nhà hát Khăn Quàng Đỏ cần phân biệt với cả khu Cung Thiếu nhi. Cửa khẩu Móng Cái cần xác nhận cửa cụ thể. Bến phà Tuần Châu chưa chắc là cảng tàu khách. Không dùng điểm Biệt điện tại hồ Lắk cho 02 Y Ngông.
- NO_POINT gồm 18 lịch còn thiếu nguồn tọa độ phù hợp, trong đó có Quảng trường 7/5 và Quảng trường 10/3. Cần kiểm chứng trước khi thêm bất kỳ tọa độ nào.

## Chuyển cho Agent C và Principal

Giữ PENDING_REVIEW cho đến khi có quyết định riêng cho từng điểm. Mỗi lần dry run kiểm tra lại ID, phiên bản nguồn, quyền, tình trạng lịch, tọa độ và hạn. Chỉ lấy các trường cho phép trong hợp đồng nhập. Không tự đẩy metadata nghiên cứu vào bảng 0009. Bỏ qua bản hết hạn, thay đổi địa điểm hoặc bị thu hồi quyền. Tệp Sprint 5 không bị sửa. Đã diễn tập offline trong tests/ui/sprint6-venues.test.ts bằng SQLite bộ nhớ. Cần Agent C xác nhận lại trên nhánh Neon thử nghiệm khi có quyền.
