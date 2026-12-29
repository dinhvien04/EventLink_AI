# QA frontend production — Agent A

**Kết luận ngày 29/12/2026 · Chưa đạt ở hai luồng chính.** Cả hai lời nhắc AI đều nhận HTTP 503. Năm lần kiểm tra vé từ hai trang chi tiết có thật đều nhận HTTP 400. Không nên đánh dấu hai luồng này đã hoạt động chỉ vì trang tải thành công.

- Đích kiểm thử [eventlink-ai.vercel.app](https://eventlink-ai.vercel.app/), khoảng 21:00–21:08 giờ Việt Nam. Trình duyệt mở trực tiếp URL production, dùng dữ liệu mà dịch vụ trả về.
- Mốc mã nguồn tham chiếu [6c80f7c](https://github.com/dinhvien04/EventLink_AI/tree/6c80f7ccd96629b4ec627d1d9882f53d5b94500d). Chưa xác định commit thực tế mà Vercel đang phục vụ. Các vị trí mã dưới đây giúp điều tra, chưa phải kết luận nguyên nhân.
- Chromium headless 158.0.8127.0, Python Playwright 1.62.0 và Playwright Test của repo. Desktop 1440×900, tablet 768×1024, mobile 390×844. Hai cấu hình nhỏ bật touch và chế độ mobile. Kiểm tra thêm một số luồng tại 320×720. Cùng múi giờ Asia/Ho_Chi_Minh.
- Mạng đi qua proxy của môi trường QA. Playwright dùng `ignoreHTTPSErrors` do Chromium không tin CA của proxy. Không đánh giá chứng chỉ TLS. Tất cả ảnh dưới đây do Playwright chụp trên production. Không dùng dữ liệu mẫu để thay kết quả thật.
- P1 là chức năng chính không hoàn tất. P2 là thông tin có thể dẫn tới quyết định sai. P3 là vấn đề về cách trình bày, dịch thuật hoặc thao tác.

## Lỗi và cách tái hiện

### A01 · P1 · Không xác minh được vé và thông báo sai loại lỗi

1. Mở [Lễ công nhận Làng nghề cây cảnh Bách Thuận](https://eventlink-ai.vercel.app/events/event_1f7fce6320b1b83afb141249) ở 390 px. Chờ tên, địa chỉ, nguồn và nút **Xác minh lại** xuất hiện.
2. Bấm nút, sau đó bấm **Thử lại**. Lặp lại việc xác minh với [Countdown Đồng Nai](https://eventlink-ai.vercel.app/events/event_d94500479b6a12a60cf187d7) ở 390 px và đi từ lịch vào cùng concert ở 320 px.
3. Cả 5 yêu cầu đều trả 400, trong đó 3 lần ở Bách Thuận và 2 lần ở Đồng Nai. [Ảnh thông báo](evidence/agent-a/verify.jpg).

Bằng chứng mạng ở 320 px, rút gọn về các trường cần thiết

```http
POST /api/events/verify
{"eventId":"event_d94500479b6a12a60cf187d7"}

HTTP 400
{"code":"BAD_REQUEST","message":"Invalid event or source reference."}
```

UI báo dịch vụ backend tạm gián đoạn dù phản hồi nêu tham chiếu không hợp lệ. Không thấy khẳng định còn vé sai. Kỳ vọng trả trạng thái có căn cứ hoặc giải thích chưa thể xác minh. Nếu dữ liệu không đủ, chỉ dẫn người dùng tới nguồn phù hợp thay vì mời lặp lại cùng yêu cầu hỏng. Đối chiếu payload ở `src/components/event-detail.tsx` với contract và xử lý lỗi trong `src/components/common.tsx`. Chưa xác định vì sao máy chủ từ chối hai tham chiếu.

### A02 · P1 · AI Assistant không trả lời

Mở [Trợ lý AI](https://eventlink-ai.vercel.app/assistant) trong hai phiên sạch. Chọn **Workshop miễn phí** trên desktop và **Ngân sách 100k** trên mobile. Cả hai `POST /api/assistant` trả 503. Lần mobile có mã `SERVICE_UNAVAILABLE`. [Ảnh mobile](evidence/agent-a/assistant.jpg).

Giao diện hiện trạng thái chờ, sau đó báo dịch vụ không khả dụng và cho phép thử lại. Không có câu trả lời giả. Cần đội dịch vụ kiểm tra khả năng phục vụ và chạy lại hai câu hỏi tới khi có câu trả lời có nguồn. Không đủ bằng chứng để kết luận thiếu khóa, hết hạn mức hay lỗi nhà cung cấp.

### A03 · P2 · Bộ lọc trống khiến người dùng hiểu sai trạng thái danh mục

Mở [Concert Hub](https://eventlink-ai.vercel.app/concerts) ở 768 px. Nhập 01/01/2027 cho cả hai ngày, lọc được 2 concert. Giữ ngày, nhập `Không có concert 999xyz` rồi bấm **Lọc concert**. UI trả 0 và nhấn mạnh “Chưa ghi nhận nguồn đồng bộ thành công”. [Ảnh kết quả](evidence/agent-a/zero.jpg).

Tái hiện tương tự ở desktop với Hà Nội ngày 31/12, từ 4 kết quả Countdown xuống 0 khi đổi từ khóa. Xóa lọc trả lại 13 concert. Nên phân biệt **không có kết quả khớp** với **chưa rõ lần đồng bộ**, ưu tiên hướng dẫn bỏ lọc. Kiểm tra nhánh `lastSuccessfulSyncAt === null` trong `src/components/concert-hub.tsx`. Đây là vấn đề thông báo, chưa có bằng chứng về lỗi đồng bộ.

### A04 · P2 · Chi tiết hiển thị mã kỹ thuật và hai cách ghi giờ

Ở hai trang trong A01, xem nhãn đầu trang và phần **Nguồn xác minh**. Bản VI hiển thị `culture` hoặc `concert`, `event_identity` và chuỗi `name=…; startsAt=…; venue=…`. Bách Thuận hiện 15:30 ở đầu trang và `08:30:00.000Z` trong nguồn. Hai mốc tương đương, cách hiển thị dễ gây nhầm. [Ảnh nguồn](evidence/agent-a/claim.jpg).

Dịch nhãn danh mục và loại bằng chứng, trình bày giờ địa phương có múi giờ. Có thể giữ dữ kiện gốc trong phần mở rộng. Tên riêng và văn bản gốc tiếng Việt trên bản EN không được tính là lỗi dịch UI. Kiểm tra `e.category` trong EventDetail và `e.claim`, `e.excerpt` trong Sources.

### A05 · P3 · Lỗi ngày vẫn bằng tiếng Việt sau khi đổi sang EN

Trên [Khám phá](https://eventlink-ai.vercel.app/) mở bộ lọc nâng cao, đặt từ 02/01/2027 tới 01/01/2027, bấm tìm rồi đổi sang tiếng Anh. Làm tương tự ở Concert Hub. Ở 768 px, `html.lang` đổi sang `en` nhưng `.form-error` vẫn giữ nguyên tiếng Việt trên cả hai trang. Khám phá cũng tái hiện ở 320 px. [Ảnh Khám phá](evidence/agent-a/datehome.jpg) · [Ảnh Concert Hub](evidence/agent-a/datehub.jpg).

Nên lưu mã lỗi và dịch khi render. Thông báo VI của Khám phá nên cho biết hai ngày được phép bằng nhau, phù hợp với phép so sánh trong `discover.tsx`.

### A06 · P3 · Nút về danh mục ghi sai phạm vi

Sau khi tìm từ trang chủ, nút **Quay lại danh mục concert** hoặc **Back to concert catalog** giữ URL ở `/` và khôi phục **Sự kiện trong danh mục** với nhiều danh mục. Đã kiểm tra với kết quả thật ở 320 px. Nên đổi nhãn thành **Quay lại danh mục sự kiện** nếu giữ hành vi này.

### A07 · P3 · Menu thu gọn vẫn mở khi nhấn Escape

Tại 768 px mở menu ở trang chủ rồi nhấn Escape. Ở 390 px trên Impact, đưa focus vào liên kết đầu tiên trước khi nhấn Escape. Cả hai lần `.menu-toggle[aria-expanded=true]` vẫn còn. Tại 390 px nhấn Tab tiếp có thể đưa focus vào trường nhập phía dưới khi menu vẫn mở. Nên đóng menu và trả focus về nút mở khi nhấn Escape. Đây là đề xuất cải thiện bàn phím, chưa kết luận vi phạm WCAG. Các liên kết vẫn điều hướng và đóng menu bình thường.

## Phạm vi kiểm tra và kết quả

9 mẫu trang × 3 kích thước = **27 lượt tải trực tiếp**. Cả 27 tài liệu HTTP 200. Đã bấm đổi VI → EN → VI, kiểm tra tiêu đề, thuộc tính ngôn ngữ và độ rộng tài liệu. Không thấy tràn ngang ở hai ngôn ngữ. Đây là kết quả tải và bố cục, không phải 27 luồng nghiệp vụ đều đạt.

| Trang | Thao tác và kết quả quan sát |
|---|---|
| `/` | 6 thẻ từ `/api/catalog/events?limit=6`. Làm mới, mở chi tiết Đà Nẵng rồi Back. Kiểm tra từ khóa, thành phố, miễn phí, xe lăn, khoảng ngày, giá và 9 lựa chọn danh mục kể cả Tất cả. Hai tìm kiếm thật gồm truy vấn nhiều điều kiện và lối tắt Văn hóa đều HTTP 200, 0 kết quả đủ bằng chứng, có cảnh báo nguồn. Xem A05–06. |
| `/concerts` | 13 thẻ. Từ khóa Countdown + Hà Nội + 31/12/2026 trả 4. Xóa và làm mới trả lại 13. Đã chọn tất cả 18 tùy chọn bổ sung ngoài mặc định và đặt lại. Nguồn đã xác minh/cũ/chưa xác minh lần lượt 11/0/2. Cả 13 chưa rõ trạng thái vé, 5 trạng thái khác trả 0. Sáu mức ngân sách đều 0, không biến giá chưa rõ thành miễn phí. Ba cách sắp xếp giữ 13 thẻ, chưa đối chứng thứ tự giá vì thiếu giá. Xem A03, A05. |
| `/concerts/calendar` | Qua lại giữa Hub và lịch, mở chi tiết concert từ lịch. Từ Hub mở nguồn, tải tệp .ics của Đồng Nai và đọc được DTSTART 20261231T100000Z, khớp 17:00 Việt Nam. Trang trước/tiếp bị vô hiệu hóa khi chỉ có một trang. |
| `/concerts/preview` | Cả ba cấu hình phát video. Từ preview mở lịch ở 320 px, qua Hub và chi tiết, quay lại Hub. Không thấy tràn ngang ở bốn màn hình này. |
| `/events/[id]` | Mở trực tiếp Bách Thuận và từ thẻ Đà Nẵng, Đồng Nai. Kiểm tra lịch, nơi, trạng thái giá, nguồn, thời điểm kiểm tra, thông tin tiếp cận, link planner mang đúng eventId và nút theo dõi chỉ bật sau khi chọn đồng ý, tắt khi bỏ chọn. ID sai `not-an-event` trả API 400 và UI báo mã không hợp lệ như dự kiến. Xem A01, A04. |
| `/assistant` | Nhập, xóa nội dung, kiểm tra nút Gửi khi ô trống, lời nhắc nhanh và trạng thái chờ/lỗi. Xem A02. |
| `/watchlist` | Chờ hết loading, làm mới, nhận danh sách trống và 0 chưa đọc. Chuông mở hộp thư, làm mới, Escape đóng và trả focus. |
| `/planner` | Từ chi tiết có đúng tên sự kiện. Thử sáu phương tiện. Ngân sách 100.000, vé 0, đi lại 25.000, khác 10.000 VND, 30 phút. Tính tại máy và POST /api/planner HTTP 200 cùng cho 35.000, còn 65.000 VND. Mở Impact. |
| `/impact` | Sau khi tải xong, 50.000 trừ 30.000 và 50 trừ 35 cho +20.000 VND, +15 phút qua cả ba loại số liệu. Nút lưu tắt → bật → tắt theo checkbox đồng ý. Không lưu bản ghi. |

**Điều hướng và khả năng tiếp cận.** Bấm đủ 6 mục menu chính trên tablet VI và desktop EN, link AI ở footer. Tab đầu tiên rồi Enter tới `#main-content`. Escape đóng và trả focus đúng ở hộp thông báo và quyền riêng tư. Không xác nhận xóa. axe-core 4.14.1 với các thẻ wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa không báo vi phạm trong 27 snapshot VI và 6 snapshot EN trên desktop. Một số snapshot VI của Watchlist/Impact vẫn ở trạng thái tải. Đã kiểm tra thêm trạng thái sau tải. Kết quả không thay thế kiểm thử trình đọc màn hình.

**Video.** Chạy bản sao nguyên vẹn của [cinematic-hero.spec.ts](../../tests/ui/cinematic-hero.spec.ts) với cấu hình tạm trỏ production, bỏ webServer local. **5/5 đạt trong 55,8 giây.** Video 30 giây, muted, playsInline, desktop rộng 960, mobile 640. Pause bằng Enter, phát tiếp và tua tới gần cuối để xác nhận vòng lặp. Chế độ giảm chuyển động và tiết kiệm dữ liệu không tải MP4. Chặn MP4 trong trình duyệt cho thấy poster và các liên kết vẫn dùng được, bỏ chặn rồi thử lại phát thành công. Video chỉ được thấy tại preview. Chưa đánh giá chất lượng từng khung chuyển cảnh hoặc FPS trên máy thật.

**Console.** Không ghi nhận pageerror hoặc thông báo hydration trong 27 lượt tải và 12 phiên tương tác bổ sung. Console có lỗi tài nguyên HTTP 400/503 như trên, gồm một 400 chủ động thử ID sai. Đã tách các request bị hủy khi đổi trang và các ca chủ động chặn mạng khỏi lỗi dịch vụ. Có cảnh báo `Target closed` từ Python Playwright khi đóng phiên sau khi thu kết quả lọc, không xuất hiện trong console trang.

## Thời gian tải quan sát

Mỗi ô là **FCP / load** theo mili giây từ Paint Timing và Navigation Timing, làm tròn. Mỗi cấu hình dùng một context mới ở trang chủ, sau đó cùng context truy cập trực tiếp các URL theo thứ tự bảng. Ba cấu hình chạy song song. FCP là lúc trình duyệt vẽ nội dung đầu tiên. Sự kiện load có thể tới trước FCP hoặc trước khi API trả danh sách.

| Trang | 1440 | 768 | 390 |
|---|---:|---:|---:|
| Khám phá | 8828 / 9183 | 8856 / 9324 | 9632 / 9730 |
| Concert Hub | 744 / 580 | 792 / 687 | 444 / 532 |
| Lịch | 928 / 820 | 796 / 771 | 568 / 550 |
| Preview | 652 / 1390 | 776 / 1447 | 1232 / 1891 |
| Chi tiết Bách Thuận | 908 / 1080 | 864 / 1037 | 696 / 837 |
| Trợ lý | 936 / 929 | 892 / 850 | 856 / 790 |
| Theo dõi | 1220 / 1079 | 660 / 849 | 904 / 1046 |
| Ngân sách | 752 / 753 | 584 / 741 | 692 / 812 |
| Tác động | 956 / 799 | 724 / 807 | 804 / 887 |

**Cần đo lại tải lần đầu.** Một lượt desktop độc lập đo TTFB/FCP/load lần đầu 7498/9552/9899 ms, reload 213/508/409 ms. Độ trễ đã lớn trước khi nhận byte đầu tiên. Cần đo từ mạng người dùng thật để tách chi phí proxy, kết nối và máy chủ. Chưa thể quy kết cho frontend hoặc video. Đây là số đo phòng thử nghiệm, không đại diện p75 hay Core Web Vitals ngoài thực tế.

## Giới hạn và kiểm tra lại

- Đã thử các loại điều khiển theo luồng trên, không bấm từng bản sao cùng nút trên mọi thẻ, không kiểm tra toàn bộ link ngoài. Chưa có trang thứ hai, hạng vé, lịch sử giá hoặc thông báo riêng để kiểm tra các nhánh tương ứng.
- Bốn lối tắt danh mục, hai lời nhắc và nút Gửi được thử thêm với POST bị chặn có chủ đích tại trình duyệt. Các lần chặn chỉ kiểm tra xử lý lỗi. Không dùng chúng làm bằng chứng 400/503. Không tạo theo dõi, lưu Impact, thay đổi quyền, mua vé hay xóa dữ liệu production.
- Chưa kiểm tra Safari, Firefox, thiết bị vật lý và người dùng có dữ liệu riêng. Sau khi đội phụ trách xử lý A01–02, chạy lại cả trường hợp có và thiếu nguồn vé cùng câu hỏi AI có dẫn chứng. Kiểm tra A03 với bộ lọc rỗng và có kết quả. Đổi ngôn ngữ ngay khi lỗi đang hiển thị để xác nhận A05.
