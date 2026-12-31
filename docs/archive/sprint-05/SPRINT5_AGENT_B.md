# Sprint 5 · Agent B

Nhánh `feat/sprint5-interactive-map` phụ thuộc PR #61, nền `6d711072bf76f03ff1f4b9d6292c4a700ecf4665`. Main khi bắt đầu là `f9e3580`.

[PR #64](https://github.com/dinhvien04/EventLink_AI/pull/64) · [HEAD và lịch sử nhánh](https://github.com/dinhvien04/EventLink_AI/commits/feat/sprint5-interactive-map/) · Commit mã nguồn đã kiểm thử `d3503bc58e1bde7754ec5d2a867b27c113424bae`. Commit bàn giao sau đó chỉ cập nhật tài liệu. SHA đầy đủ của HEAD nằm trong mô tả PR.

## Mốc 1 · Dữ liệu bản đồ

- `src/lib/event-map.ts` và `tests/ui/event-map.test.ts` bổ sung đọc catalog, lọc giờ Việt Nam, thành phố, khu vực, ngân sách, trạng thái lịch, cụm theo điểm ảnh và khoảng cách đường chim bay.
- Hợp đồng tọa độ đã được đồng bộ với PR #63 ở mốc 3.
- Kiểm tra đầu tiên đạt 5/5 bài unit. Chưa kiểm chứng giao diện tại mốc này.
- Tiếp theo làm route, chi tiết, vé, kiểm thử trình duyệt và cập nhật báo cáo. Không kích hoạt dịch vụ, migration hay chỉnh sửa production.

## Mốc 2 · [Draft PR #64](https://github.com/dinhvien04/EventLink_AI/pull/64)

Route `/map` dùng Leaflet 1.9.4 tải riêng. Chỉ thêm một mục vào `shell.tsx`, một trạng thái công khai ở `list-return.ts` và nhãn quay lại trong Event Detail. Chưa lưu vị trí người dùng vào history hay storage. Bộ lọc áp dụng trên các trang đã tải, mỗi luồng đọc tối đa 4 trang × 20 sự kiện mỗi đợt. Chọn tải thêm khi còn cursor. Chỉ đường chỉ truyền đích đến Google Maps.

- Nền tối cục bộ là dữ liệu [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) từ world-atlas 2.0.2, lớp đất và hình học Việt Nam ở tỷ lệ 1:50 triệu, cắt vùng và làm tròn. Xem `src/components/map/atlas-LICENSE.txt`. Bản đồ khái quát chỉ dùng để định hướng. Nhãn thành phố từ [GeoNames](https://www.geonames.org/) qua cities.json 1.1.67, chọn và Việt hóa theo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Không dùng nhãn thay tọa độ sự kiện.
- Chỉ tải lớp đường phố khi người dùng bật. Xem [OSM Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/). Trình duyệt tải trực tiếp vùng đang xem, giữ cache HTTP và attribution, không tải hàng loạt. Cần xem lại nhà cung cấp trước khi có lưu lượng lớn.
- Playwright 3/3 đạt trên Chromium 158 với fixture. Kiểm tra cụm, chọn ghim, đồng ý theo dõi, quay lại, bộ lọc, cho phép/từ chối định vị, các bán kính, axe và chiều rộng từ 320 đến 1920px. Đã kiểm tra trực quan nền bản đồ trên desktop và mobile.

## Mốc 3 · Hợp đồng Agent C

Đã đối chiếu nhánh của Agent C tại `c2af62e`. Đọc song song GET catalog thường và POST `/api/catalog/map` với bbox toàn quốc cố định, từng luồng có cursor riêng. Không gửi vị trí cá nhân. Dùng `event.location` có latitude, longitude, sourceUrl HTTPS và verifiedAt hợp lệ. Chỉ ghép vị trí khi trùng ID, địa điểm, thành phố và ngày giờ. Cờ map tắt, 404, 503 hoặc chưa có tọa độ được duyệt vẫn xem được danh sách. Cần Principal tích hợp #63 và dữ liệu có quyền để có ghim thật. Đạt build, unit 5/5 và Playwright bản đồ 4/4 với fixture khớp hợp đồng.

## Mốc 4 · Chi tiết và vé

- `event-detail.tsx`, `map/venue.tsx`, `related-events.tsx`, `map/map.module.css` hiển thị bản đồ nhỏ khi xác nhận vị trí, chỉ đường, trạng thái và lịch liên quan. Khi nhấn xem lịch, chỉ đọc tối đa 3 trang catalog cùng danh mục. “Các suất khác” dựa vào cùng tên chuẩn hóa, khác giờ, không mâu thuẫn đơn vị tổ chức. Sự kiện tương tự ưu tiên cùng thành phố. Chưa có mã chuỗi chương trình để liên kết chắc chắn mọi suất.
- `concert-calendar.ts` và `concert-calendar-action.tsx` tái dùng bộ xuất RFC 5545 cho các loại sự kiện. Lịch mở bán vẫn chỉ dành cho concert có bằng chứng đúng. Không tự thêm giờ kết thúc.
- `event-pass.tsx` và CSS cục bộ giữ cảnh báo minh họa, thêm sao chép độc lập với Web Share, chỉ gắn ảnh mặt vé khi mở, ánh màu nhẹ theo con trỏ và tắt khi giảm chuyển động. Không sinh QR hoặc cấp vé.
- Liên kết đăng ký cần URL HTTPS trùng bằng chứng đúng hạng vé từ nguồn có thẩm quyền còn hiệu lực. Kiểm chứng bằng dữ liệu hiện có, không tự truy cập URL bên ngoài để thử đặt vé. Sự kiện đã kết thúc, qua ngày không rõ giờ kết thúc, hoãn hoặc hủy không hiển thị thao tác mua, tải lịch hoặc vé minh họa.
- Đã chạy `event-map.spec.ts` và `discovery.spec.ts`, 19/19 đạt, gồm thao tác chạm, giảm chuyển động và quay lại danh sách. Preview yêu cầu đăng nhập Vercel.

## Mốc 5 · Kết quả trước review ngày 31/12/2026

| Hạng mục | Trạng thái | Phạm vi |
| --- | --- | --- |
| Cài sạch, lint, typecheck, build và kiểm tra diff | PASS | Node 24.24.0, `npm ci --no-audit --no-fund --prefer-offline`, `npm run lint`, `npm run typecheck`, `npm run build`, `git diff --check` |
| `npm test` | PASS | 34/34, đã tính trong bộ regression |
| Regression của EventLink CI | PASS / SKIPPED | 277 đạt, 0 lỗi, 12 bỏ qua do cần Neon riêng. Lệnh `node --experimental-strip-types --test tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts` |
| `npm run test:e2e -- --workers=2` | PASS | 89/89, Chromium 158, gồm 7 bài mới trong `event-map.spec.ts`. Dùng fixture, AI và cron tắt |
| Liên thông #63 | PASS | 2/2 ở thư mục tạm với SQLite trong bộ nhớ. Dùng handler POST của `c2af62eeefcf8fc45b15131221cf431946f58a96`, thay fetch trong test để chuyển body từ `mappedPage` tới handler. Kiểm tra bbox, lọc Hà Nội, 4 ghim, 3 điểm trong 2 km theo khoảng cách và 0 điểm sau khi hết hiệu lực. Không có dữ liệu thật hoặc kết nối Neon trong phép thử này |
| GitHub Actions | SKIPPED | Workflow tự chạy cho main. PR phụ thuộc nhắm vào `feat/v4-event-experience`. Đã chạy các bước tương ứng cục bộ |
| Vercel | PASS / BLOCKED | GitHub báo Vercel và Preview Comments thành công cho `d3503bc`. Mở /map trên Preview chuyển tới đăng nhập Vercel, chưa xác nhận hoạt động trên Preview |

### Các file trong PR

- Phụ thuộc duy nhất thêm vào runtime là Leaflet. `package.json` và `package-lock.json` cũng thêm `@types/leaflet` cho phát triển.
- Route và điều hướng gồm `src/app/map/page.tsx`, `src/components/shell.tsx`, `src/lib/list-return.ts`. Không sửa layout hoặc CSS toàn cục.
- Logic và hình học gồm `src/lib/event-map.ts` và các file trong `src/components/map/` gồm `event-map.tsx`, `atlas.tsx`, `land.json`, `atlas-LICENSE.txt`, `map.module.css`, `venue.tsx`.
- Chi tiết và lịch gồm `src/lib/concert-calendar.ts` cùng các file trong `src/components/` gồm `concert-calendar-action.tsx`, `event-detail.tsx`, `event-pass.module.css`, `event-pass.tsx`, `related-events.tsx`.
- Kiểm thử và bàn giao gồm `tests/ui/event-map.test.ts`, `tests/ui/event-map.spec.ts`, `docs/archive/sprint-05/SPRINT5_AGENT_B.md`.

### Việc còn lại cho tích hợp

1. Principal xem diff của #64 trên #61. Sau khi tích hợp #61, kiểm tra lại base, mục điều hướng trong shell và lockfile với nhánh thiết kế. Chạy lại CI trên bản tích hợp.
2. Phối hợp Agent C kiểm tra #63 trong môi trường cho phép với tọa độ đã duyệt. Khi chưa có nguồn, danh sách vẫn dùng được và tìm gần tôi không có kết quả theo khoảng cách. Lọc trên các trang đã tải, chọn tải thêm để mở rộng. Vị trí người dùng chỉ ở bộ nhớ của trang. Thoát trang cần chọn lại tìm gần tôi.
3. Trên Preview được cấp quyền, kiểm tra `/map` ở cả hai ngôn ngữ, chọn ghim, mở chi tiết và quay lại. Đối chiếu điểm trên nguồn được duyệt. Kiểm tra lớp đường phố tùy chọn, quyền vị trí, Web Share, chạm trên thiết bị thật và nhập lịch vào Google Calendar và Apple Calendar. Đã kiểm tra nội dung tệp và thao tác trên Chromium mô phỏng, chưa kiểm tra trực tiếp các ứng dụng này.
4. Rollback trước tích hợp chỉ cần bỏ qua #64. Sau tích hợp, revert commit tích hợp của riêng #64 trên nhánh sửa lỗi và chạy lại regression. Không có migration, biến môi trường mới hoặc dữ liệu cần khôi phục trong PR này.
