# Sprint 6 · Agent A · QA, bảo mật và hồi quy

[PR #76](https://github.com/dinhvien04/EventLink_AI/pull/76) tham chiếu [Issue #71](https://github.com/dinhvien04/EventLink_AI/issues/71) và [Issue #70](https://github.com/dinhvien04/EventLink_AI/issues/70). Nhánh `qa/sprint6-production-readiness` theo phân công Sprint 6, thay tên nhánh gợi ý cũ của #71. Base main `35c1466f73b8ab8233d8ec029c74a62923084436`, không có thay đổi mới sau mốc bàn giao ở lần fetch kiểm tra. Mốc đầu `1c1a74e`, mã đã kiểm thử `b68895c0741250c30d758485dcb64098f6c68b4c` đã qua [GitHub Actions](https://github.com/dinhvien04/EventLink_AI/actions/runs/52910477881). [Lịch sử và SHA mới nhất](https://github.com/dinhvien04/EventLink_AI/pull/76/commits). Commit cuối chỉ cập nhật tài liệu.

**READY_FOR_REVIEW cho QA. BLOCKED xác nhận vận hành ghim trên production và API của Preview.** Xem [bằng chứng và lỗi P0–P2](SPRINT6_PRODUCTION_QA.md).

## Tệp thay đổi

- `scripts/smoke-preview.ts` kiểm tra HTML, vùng Discover, dữ liệu, phân trang, ID và trạng thái bản đồ. Không thêm thư viện hay thay đổi runtime.
- `tests/ui/sprint6-smoke.test.ts` có 25 ca mock cho script, gồm lỗi giao thức, hết quota, thời gian chờ, API được bảo vệ, mã trùng, trang thưa, dữ liệu hết hạn và tọa độ.
- `tests/ui/sprint6-production.spec.ts` có hai ca Playwright cô lập về bản đồ, bộ lọc, bàn phím, quyền vị trí, điều hướng và retry.
- `tests/workspace/sprint6-map-readiness.test.ts` dùng handler thật và SQLite trong bộ nhớ để phân biệt bốn trạng thái cấu hình.
- `docs/archive/sprint-06/SPRINT6_AGENT_A.md` và `docs/archive/sprint-06/SPRINT6_PRODUCTION_QA.md` bàn giao kết quả.

## Smoke sau mỗi deployment

Dùng Node 24 tại thư mục gốc. Nhập origin HTTPS chính xác của deployment EventLink, không có query, đường dẫn, cookie, thông tin đăng nhập hay token. Script không mặc định production, không tự theo redirect, không gọi provider và không dùng biến môi trường của DB.

```sh
node --experimental-strip-types scripts/smoke-preview.ts https://eventlink-ai-git-qa-sprint6-product-9e35bd-dinhvien04s-projects.vercel.app
node --experimental-strip-types scripts/smoke-preview.ts https://eventlink-ai.vercel.app --production
```

- Mã 0 khi các kiểm tra bắt buộc đạt. Xem thêm `mapReady` và dòng `map`. Bản đồ tắt, trả 503 hoặc chưa có điểm không chặn phần bắt buộc của #71. Chỉ coi tính năng ghim sẵn sàng khi có dữ liệu hợp lệ, không xem mã 0 là đủ để phát hành bản đồ.
- Mã 1 khi kiểm tra bắt buộc thất bại hoặc phản hồi không hợp lệ. Mã 2 khi thiếu/sai URL hoặc bị bảo vệ. SSO 302 tới Vercel hay 401/403 là BLOCKED. Không nhập token vào lệnh hoặc log.
- `EMPTY` là HTTP 200 có mảng trống trong phạm vi đã đọc. Có thể do bộ lọc, duyệt nguồn, chưa đồng bộ hoặc không có dữ liệu đủ điều kiện. Chỉ xác nhận DB rỗng khi có bằng chứng từ DB thử nghiệm cô lập. `staleSnapshot` ghi nhận cờ nguồn. `EXPIRED` và `PARTLY_EXPIRED` theo giờ kết thúc hoặc ngày bắt đầu tại Việt Nam. Không suy ra trạng thái vé.
- `DISABLED` và `DATABASE_UNAVAILABLE` cần tín hiệu rõ ràng từ API. Lỗi 503 chung là `UNAVAILABLE`. Đối chiếu nhãn log cố định của server, không hiển thị chi tiết driver. `TIMEOUT` gồm HTTP 408/504 hay quá 30 giây. `QUOTA` cần mã QUOTA_EXCEEDED. 429 chung là `RATE_LIMIT`.
- Kiểm tra tối đa hai trang mỗi danh sách, không ghi cursor hoặc ID ra stdout. Test HTML không thay thế trình duyệt. Chỉ đọc HTML của Watchlist vì API khách có thể tạo phiên.

Trên Preview, Principal cần xác nhận phạm vi ENV đúng nhánh, dùng DB thử nghiệm độc lập với role tối thiểu, không tái sử dụng URL hoặc credential production. Agent C kiểm tra 0009 và quyền đọc trước khi thử bật map. Tách 0010 cho luồng duyệt, để cron tắt. Chạy lại lệnh với origin được phép truy cập. Nếu gặp SSO, dừng và ghi BLOCKED.

## Xác minh cục bộ

```sh
export CI=1 NEXT_TELEMETRY_DISABLED=1 EVENTLINK_AI_ENABLED=0 WATCH_CRON_ENABLED=0
npm ci --no-audit --no-fund
npm run lint
npm run typecheck
npm test
node --experimental-strip-types --test tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts
npm run build
npm run test:e2e
git diff --check origin/main...HEAD
```

| Kiểm tra | Kết quả |
|---|---|
| Cài sạch, lint, typecheck, build, diff | PASS |
| npm test | PASS 146, đã nằm trong bộ Node |
| Node như CI | 404 PASS, 0 FAIL, 12 SKIPPED cần Neon riêng |
| Playwright local | PASS 108/108, Chromium 158 qua PLAYWRIGHT_CHROMIUM_EXECUTABLE |
| Bản ghép thử ngoài nhánh QA | PASS build, 428 Node đạt, 12 SKIPPED, 17/17 Playwright chọn lọc (map, concierge, QA). Ghép tạm B `350b076`, C `6fb9cd0`, D `edd2dcb` trên QA `b68895c`, không push mã ghép |
| Preview #76 | BLOCKED SSO 302, không dùng credential |
| Production | PASS phần bắt buộc, FAIL bản đồ 503 |

Trong lúc phát triển, ca trang đầu rỗng chưa lấy ID thật ở trang hai và kiểm tra ghim chưa phát hiện vị trí sai. Đã sửa script, dùng validator event và venuePoint của ứng dụng, chạy lại toàn bộ. Không bỏ test. Ca English countdown từ Sprint 5 đã qua trên main.

## Đối soát dữ liệu của Agent D

[PR #75](https://github.com/dinhvien04/EventLink_AI/pull/75) tại `8e0f194`, kiểm tra lại đến `edd2dcb`, dữ liệu không đổi. Đối soát trực tiếp hai JSON Sprint 6 với `docs/data/sprint5/events.json`. Tập candidateId bằng nhau, 124 mã và 124 occurrenceKey khác nhau. Kiểm tra sourceId, evidence, giờ địa phương, thứ tự thời gian, UNKNOWN cho vé, cờ nguồn chờ quyền và không cho tự động thu thập. 112 thể thao và 10 triển lãm có giờ cụ thể, 2 văn hóa chỉ có ngày.

| Nguồn | Chờ quyền | Chưa xác minh |
|---|---:|---:|
| VPF 1 | 55 | 1 |
| VPF 2 | 56 | 0 |
| SECC | 10 | 0 |
| Chơn Thành và Yên Phong | 0 | 2 |
| Tổng | 121 | 3 |

`ready-import.json` có 0 item. Không có lịch để phê duyệt nhập. Đây là kiểm tra độc lập hồ sơ và điều kiện chặn nhập, chưa xác minh lại từng bài nguồn. Nếu có manifest mới, kiểm lại quyền, trùng suất và thời gian trên sandbox trước khi Agent C dry-run.

## Bàn giao cho Principal

1. Đối chiếu P0 với [#77](https://github.com/dinhvien04/EventLink_AI/pull/77). Agent C báo thiếu cờ map và 0009 trên production. Xác nhận migration và quyền qua DB thử nghiệm trước khi xem xét bật cờ. Kiểm tra dữ liệu địa điểm riêng với B. Không chuyển PENDING thành tọa độ thật.
2. Nhận bản sửa Gần tôi từ #74, chạy lại test 503 giữa trang. Phối hợp chủ workspace rà tác dụng ghi của GET Watchlist. Không chạy kiểm tra tải production.
3. Chạy smoke Preview sau khi có quyền. Chỉ Principal quyết định tích hợp, phát hành và kiểm tra lại sau deploy. Chưa xác minh Safari, thiết bị vật lý, cấp quyền vị trí thực hoặc nhà cung cấp AI.

Không có bước kích hoạt cho PR QA. Để rollback, đóng PR hoặc revert riêng thay đổi test, script và hai tài liệu. Không cần thao tác DB, cron, ENV hay migration.
