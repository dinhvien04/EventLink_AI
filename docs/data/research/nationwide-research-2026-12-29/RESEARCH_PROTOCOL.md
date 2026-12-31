# Quy chuẩn bàn giao dữ liệu sự kiện (Dành cho Agent A–D)

**Phạm vi:** repo `dinhvien04/EventLink_AI`, nhánh bố trí `research/nationwide-20261229-dispatch`. Chỉ nghiên cứu và ghi tài liệu/dữ liệu có nguồn; không triển khai. Đọc thêm `docs/data/source-review/README.md`, `docs/archive/discovery/LEAD2_PRODUCTION_DATA_ACTIVATION_2026-12-28.md` và `docs/archive/discovery/PRINCIPAL_CATALOG_PRODUCTION_ACTIVATION_2026-12-29.md` để hiểu giới hạn ingest. Không chỉnh file của agent khác.

## 1. Yêu cầu dữ liệu

- Tìm tất cả nhóm: concert/liveshow/countdown/nhạc hội; culture/lễ hội; exhibition/hội chợ; education/workshop; career/job fair; community; sports; esports; other. Ưu tiên 40–60% âm nhạc ở tỉnh có chương trình tương ứng; không ép tỉnh nhỏ. Tìm sự kiện miễn phí và trả phí, không đặt bộ lọc miễn phí bắt buộc.
- Cửa sổ rolling 90 ngày từ ngày nghiên cứu (Asia/Ho_Chi_Minh, UTC+7); ưu tiên 14–30 ngày gần nhất, tiếp đó 31–90 ngày. Bao gồm sự kiện đang diễn ra nếu có ngày kết thúc tương lai. Không lấy sự kiện đã qua, trừ ghi chú ngắn lý do loại để tránh tái nhập.
- Mục tiêu 5–10 ứng viên thật mỗi tỉnh nếu có. Làm hết 34 tỉnh được phân trước khi đào sâu tỉnh lớn. Mỗi tỉnh tối thiểu rà 3 góc: cổng tỉnh/Sở VHTTDL, nhà tổ chức/địa điểm, kết quả web tìm kiếm có liên kết nguồn gốc. Tìm theo cả tên cũ và địa danh thành phố/huyện/phường nổi tiếng (mapping); báo coverage kể cả khi không thấy.
- Không dùng fixture, không bịa ngày/giờ/người biểu diễn/giá/tình trạng vé. Không lấy bài cũ rồi thay năm. Lịch chưa công bố = HOLD. Tiệc/triển lãm thường trực không có cửa sổ thời gian không coi là suất.
- Ví dụ truy vấn: "<tỉnh/địa danh> concert liveshow lịch biểu diễn tháng 1 2027"; "<tỉnh> lễ hội hội chợ triển lãm workshop tháng 2 2027"; "site:<cổng tỉnh đã xác định> chương trình nghệ thuật lịch 2027"; thêm nguyên văn tên nghệ sĩ/địa điểm khi tìm được. Kiểm tra ngày bài đăng và ngày sự kiện, không nhầm hai loại ngày.

## 2. Nguồn và quyền sử dụng

1. Ưu tiên trang chi tiết/ thông báo chính thức của cơ quan tổ chức hoặc nhà tổ chức; cổng tỉnh/Sở/nhà văn hóa, đơn vị trường học, thể thao. Trang tổng hợp, bài báo, fanpage và sàn vé là LEAD khi chưa xác minh, không suy ra chính thức chỉ từ host.
2. Web search chỉ là công cụ tìm, không phải nguồn chính thức. Mở trang chi tiết công khai hoặc kết quả lập chỉ mục, đối chiếu các trường thực tế, ghi URL HTTPS chuẩn, phương thức và thời điểm kiểm tra. Mỗi phần thông tin cần evidence và URL đúng suất. Trích **dữ kiện tự diễn đạt** ngắn như tên, ngày, nơi; không sao chép bài, hình, poster, video, sơ đồ ghế, lời bài hát, dữ liệu cá nhân.
3. Kiểm tra policy/API/license đúng nguồn. `MANUAL_FACTS_ALLOWED` nếu có căn cứ rõ ràng cho việc lưu/hiển thị các dữ kiện thực tế kèm nguồn trong phạm vi dự án; ghi link policy chính xác, điều/khoản, điều kiện và lý do áp dụng. `SCHEDULED_API_ALLOWED` chỉ khi quyền dùng API/tự động và lưu/hiển thị rõ ràng, ghi limits và attribution. Nếu chỉ công khai, robots.txt cho phép, không có policy, bên thứ ba hoặc điều kiện không rõ: `HOLD_PERMISSION`. Nếu cấm hoặc bị yêu cầu gỡ: `BLOCKED` (chỉ ghi URL và lý do). Không xin/tự tạo quyền, không giả quyết định pháp lý; Principal là người review cuối. Không crawl bot nguồn cấm tự động, vượt captcha/paywall, gọi endpoint ẩn, dùng key/cookie của user hoặc dịch vụ trả phí. Không gửi email thay chủ repo.
4. Nguồn tham khảo ưu tiên ở các tỉnh có chính sách công khai, ví dụ Đà Nẵng có QĐ 777/QĐ-UBND 02/03/2026 kèm ghi nguồn; HanoiGo công bố chính sách phân biệt dữ kiện với nội dung được bảo hộ, và cấm thu thập tự động. Chỉ dùng đúng phạm vi đã kiểm chứng; không cấp quyền crawl host. Ticketbox chưa có xác nhận quyền thu thập trong trao đổi trước. Không gán giá, trạng thái còn vé miễn phí nếu không có công bố cụ thể.
5. Bản ghi `READY_REVIEW` có nguồn, thời gian, nơi chốn rõ + quyền sử dụng dữ kiện được ghi nhận. `HOLD` nếu bất kỳ trường cốt lõi hoặc quyền còn mơ hồ. `REJECTED` chỉ cần ghi lý do; không lẫn trong danh sách ready. Các nhãn này không phải quyền production.

## 3. Dữ liệu bàn giao: JSON thống nhất

File `results/agent-X/events.json`, X là A/B/C/D. UTF-8. Dùng schema dưới đây. Ví dụ chỉ giải thích định dạng, không nhập ví dụ vào dữ liệu thật. Các giá trị không biết dùng null hoặc [] chứ không đoán.

```json
{
  "schema": "eventlink.nationwide-research.v1",
  "agent": "X",
  "reviewedAt": "2026-12-29T00:00:00.000Z",
  "windowDays": 90,
  "timezone": "Asia/Ho_Chi_Minh",
  "provinceCoverage": [
    {"provinceCode": "XX", "provinceName": "Tên tỉnh được phân", "searchQueries": ["truy vấn thực tế"], "sourcesChecked": 0, "readyCount": 0, "holdCount": 0, "notes": "Điều đã kiểm tra"}
  ],
  "sources": [
    {"sourceId": "x-XX-001", "url": "https://example.org/event-detail", "publisher": "Đơn vị công bố", "role": "official_organizer", "accessMethod": "WEB_INDEX_MANUAL_REVIEW", "checkedAt": "2026-12-29T00:00:00.000Z", "permissionStatus": "HOLD_PERMISSION", "policyUrl": null, "permissionBasis": null, "attribution": "Tên nguồn", "automationAllowed": false, "limitations": "Ví dụ format, không phải dữ liệu thật"}
  ],
  "events": [
    {"candidateId": "x-XX-001", "provinceCode": "XX", "provinceName": "Tên tỉnh hiện hành", "locality": "Địa danh/phường thực tế", "title": "Tên chương trình", "category": "concert", "organizer": null, "artistNames": [], "venue": "Địa điểm", "city": "Tên thành phố/khu vực tìm kiếm", "country": "VN", "localStartDate": "2027-01-01", "localEndDate": null, "startPrecision": "date_only", "endPrecision": "unknown", "startsAt": null, "endsAt": null, "timezone": "Asia/Ho_Chi_Minh", "occurrenceKey": "province|venue|title|date|time-or-unknown", "sourceIds": ["x-XX-001"], "officialUrl": null, "facts": [{"sourceId": "x-XX-001", "claim": "event_identity", "value": "Dữ kiện viết lại ngắn", "checkedAt": "2026-12-29T00:00:00.000Z"}], "priceMin": null, "priceMax": null, "currency": null, "freeAdmission": null, "ticketStatus": "UNKNOWN", "status": "HOLD", "holdReason": "Chưa có giờ và quyền", "notes": ""}
  ],
  "rejected": [{"url": "https://example.org/old", "reason": "Lý do loại"}]
}
```

**Ràng buộc**:
- Mã tỉnh theo `province-map.json`, hai chữ số dạng string. Mỗi tỉnh được phân xuất hiện đúng một lần trong `provinceCoverage`; số lượng phải khớp event rows. Namespace nguồn/candidate X viết thường; code đúng tỉnh.
- `category` ∈ education, career, community, culture, exhibition, sports, concert, esports, other. `role` ∈ official_organizer, authorized_seller, secondary, unknown. Chỉ đánh official/authorized khi có bằng chứng quan hệ, không mặc định từ search result.
- `startPrecision/endPrecision` ∈ exact_time, date_only, unknown. Exact_time: ISO UTC Z chuẩn, chuyển từ giờ VN; date_only: giữ local date, không tự gán 00:00 thành giờ thật; unknown để null. Ngày/giờ cuối không trước ngày bắt đầu. Có lịch nhiều đêm: một suất = một bản ghi, khác giờ/địa điểm/đêm giữ riêng. Chuỗi nhiều ngày không có từng suất: một series ghi rõ giờ mở theo ngày.
- `ticketStatus` giữ UNKNOWN trong review tĩnh (không có xác minh live). Giá/free chỉ khi nguồn gốc công bố chính xác; ghi facts, không thể hiện còn vé. Trang đăng ký miễn phí không đồng nghĩa vé còn.
- So trùng theo title chuẩn hóa + tỉnh + venue + localStartDate + giờ; giữ một row và nhiều sourceIds cho cùng một suất. Nguồn mâu thuẫn ghi HOLD và cả hai URL, không chọn đại. `occurrenceKey` không bao gồm tracking param hay ngày lấy dữ liệu. Không gộp tour ở nhiều tỉnh thành một event. Không tự đặt canonical event_id của production; Principal chuyển đổi qua importer sau.
- `reviewedAt/checkedAt` dùng thời điểm thực UTC, không sửa để giả độ tươi. URL canonical HTTPS bỏ tracking (utm...) nhưng giữ path và query mang identity. Policy link có thể khác event URL, không thu thập mật khẩu/secret.

## 4. Git và bàn giao

- Branch từ `research/nationwide-20261229-dispatch`, đúng branch riêng trong prompt; chỉ commit 2 file dưới `docs/data/research/nationwide-research-2026-12-29/results/agent-X/` (được thêm file evidence factual nếu thật sự cần). Kiểm tra JSON parse được; mọi sourceId tham chiếu tồn tại, coverage không thiếu, không có tỉnh ngoài phạm vi, các suất không trùng. Sử dụng local JSON validation hoặc GitHub connector nếu không chạy shell.
- HANDOFF.md ghi: thời điểm/truy vấn; bảng từng tỉnh ready/hold/fail/nguồn; top concert; URL source policy, giới hạn tự động; conflict/alias; tổng count; kiểm tra đã chạy; commit/PR. Chỉ mô tả điều thật sự làm được (nếu không có công cụ Web Search, nêu blocker; không bịa).
- Mở PR vào `research/nationwide-20261229-dispatch` (không main). Không tự merge, không deploy, không write Neon, không chạy cron, không thay env, không gọi Tavily/Exa production. Các chat báo Principal link PR + số tỉnh đã kiểm tra + số READY_REVIEW/HOLD + 3 nguồn có quyền rõ (nếu có).
- Principal sẽ hợp nhất 4 manifest theo `provinceCode`, đối chiếu cross-province duplicates, duyệt quyền và chuyển theo batch <=12 qua guard hiện có. Không đưa source HOLD vào catalog và không xóa lịch sử.
