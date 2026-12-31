# Sprint 5 · Agent A · QA frontend

[PR #67](https://github.com/dinhvien04/EventLink_AI/pull/67) · `qa/sprint5-agent-a-frontend` → `main` tại `f9e3580a385d9f0a074b787d6348f0e400d7e460` (đã có #59 và lịch sử #14). [Commit mới nhất](https://github.com/dinhvien04/EventLink_AI/pull/67/commits). Chỉ thay đổi `tests/ui/sprint5-agent-a.spec.ts` và tài liệu này.

## Kiểm thử hồi quy

Mốc 1 tại `a68a72c` đã qua [EventLink CI](https://github.com/dinhvien04/EventLink_AI/actions/runs/52799767182). Hai ca đầu kiểm tra lỗi 503. Mốc 2 tại `d66ed23026d958eb3eee92df952b828b36b3721d` mở rộng thành sáu ca và đã qua [EventLink CI](https://github.com/dinhvien04/EventLink_AI/actions/runs/52903611074). Mốc cuối chỉ cập nhật tài liệu. SHA đầu nhánh có trong mô tả PR.

1. Catalog và concerts cùng trả 503 ở 320 px. Ẩn lỗi nội bộ, chuyển VI → EN, dùng Enter để thử lại và phục hồi.
2. Lỗi khi lọc thể thao. Giữ nguyên bộ lọc khi thử lại và không thay kết quả bằng concert.
3. Giới hạn 429. Chờ người dùng thử lại trên đúng API.
4. Lúc 00:01 giờ Việt Nam. Ẩn lịch đã hết hạn, giữ sự kiện nhiều ngày và hai suất trùng tên. Đi tiếp từ trang rỗng, bảo toàn cursor có ký tự đặc biệt và dừng khi cursor lặp.
5. Phản hồi Âm nhạc về sau Thể thao. Không cho kết quả cũ thay lựa chọn mới.
6. Kiểm tra tràn ngang, focus liên kết chi tiết, chế độ giảm chuyển động, tiết kiệm dữ liệu và giá chưa biết ở 320, 375, 390, 768, 1024, 1440, 1920 px. Đổi ngôn ngữ sau khi đổi kích thước.

Các ca dùng đồng hồ cố định và fixture cục bộ. Theo dõi lỗi JS, hydration, chặn các lệnh ghi và yêu cầu AI/tìm kiếm ngoài dự kiến trên các tuyến đã khai báo. Không thêm dependency, không sửa runtime, không dùng dữ liệu production.

## Kết quả trên main và V4

- Nhánh QA trên main · PASS npm ci, lint, typecheck, build, npm test (29), lệnh Node của CI (272 đạt, 12 bỏ qua do cần Neon riêng), Playwright toàn bộ (81 ca, gồm 6 ca mới). Lint đã chạy lại độc lập sau khi Playwright dọn thư mục test-results trong lúc ESLint đọc.
- Bản ghép cục bộ #60 `735f462`, #61 `6d71107`, #62 `f2f048a` · PASS build, lệnh Node (284 đạt, 12 bỏ qua), Playwright toàn bộ ở mốc 1 (88 ca). Thử riêng trên mobile 390 px với fixture của #62, lọc Âm nhạc → Gợi ý cho tôi → nhập Hanoi, không đồng ý lưu → Chi tiết → Xem vé 3D → Escape → Quay lại khám phá. PASS, giữ bộ lọc, có cảnh báo vé minh họa, một lượt gọi AI giả lập, không lưu lựa chọn và không tải lại catalog.

## Kiểm tra tích hợp với Principal

Bản [#69](https://github.com/dinhvien04/EventLink_AI/pull/69) tại `9b7e35ae868a5b3af5d254f025b208c4ba0186d0` có #66 `62e91d3` (gồm #60–62), #63 `c2af62e`, #64 `d527f61`, #65 `4aa0791`, #68 `010917b` và mốc 1 của #67. Trong worktree riêng, thay duy nhất bản test mốc 1 bằng file tại `d66ed23` trước khi chạy suite. Không push bản ghép. [CI của #69](https://github.com/dinhvien04/EventLink_AI/actions/runs/52902652788) kiểm tra bản chưa bổ sung 4 ca này.

- PASS cài sạch, lint, typecheck, build, Node 370 đạt, 12 SKIPPED cần Neon riêng. Playwright 103/103 đạt (3 phút 48 giây).
- PASS 11/11 lượt riêng khi các yêu cầu `/api/**` nhận 503. Kiểm tra trang chủ, concert, lịch, preview video, bản đồ, chi tiết, ngân sách, theo dõi, tác động, trợ lý và 404. Với mỗi trang, thử VI và EN ở 320, 768, 1440 px khi bật giảm chuyển động. Không tràn ngang vượt 1 px, không lộ thông báo chẩn đoán giả lập, không bắt gặp lỗi JS hoặc hydration.
- PASS 320 px với fixture của #64. Giả lập riêng API bản đồ trả 503, tìm `da nang`, chuyển sang EN, vào chi tiết rồi dùng Back. Danh sách giữ đúng một sự kiện, từ khóa còn nguyên, không gọi lại catalog, không tràn ngang.
- PASS 390 px khi đi từ bộ lọc qua gợi ý và vé 3D như mốc trước. #68 ưu tiên catalog. Khi catalog đã có đủ 5 gợi ý, kết quả đúng là **0** yêu cầu AI. Lúc đầu phép thử riêng kỳ vọng 1 theo #62. Đã đối chiếu với logic #68 và chạy lại với đúng yêu cầu, gồm 3 lần đọc catalog (ban đầu, lọc, gợi ý), giữ nguyên Âm nhạc sau khi quay lại.
- FAIL một ca kiểm tra riêng về tiếng Anh bên dưới. Các phép thử bổ sung này chạy trong worktree tích hợp, không tính vào suite tự động của PR.

### A5-EN-01 · Mức nhẹ · Agent D · #68

Tái hiện hai lần trên #69 ở 320 × 760 với fixture của `tests/ui/concierge.spec.ts`. Ngày tại Việt Nam là 01/01/2027. Tìm concert Hà Nội, đổi sang EN và hỏi số ngày tới suất thứ hai vào 02/01. Trợ lý chọn đúng suất, trả `TEST FIXTURE show-2 · Second hall, Hà Nội · 2 Jan 2027, 21:00 · 1 days left`. Mong đợi `1 day left`. Chuyển lại VI vẫn đúng suất và có `Còn 1 ngày`. [Nhánh đếm ngày](https://github.com/dinhvien04/EventLink_AI/blob/9b7e35ae868a5b3af5d254f025b208c4ba0186d0/src/lib/concierge-runtime.ts#L181) dùng số nhiều cho mọi giá trị dương. Đề nghị Agent D xử lý riêng số 1 và giữ số nhiều từ 2 ngày.

Đoạn tái hiện dùng hai helper `mock` và `send` của spec trên #68 hoặc #69. Chỉ chạy trên nhánh có Concierge.

```ts
test("English countdown uses singular for one day", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  const count = await mock(page);
  await send(page, "concert Hà Nội");
  await expect(page.locator(".chat-turn article")).toHaveCount(2);
  await page.getByRole("button", { name: /Chuyển sang tiếng Anh/ }).click();
  const answer = await send(page, "How many days until the second event?");
  await expect(answer).toContainText("Second hall");
  expect.soft(await answer.innerText()).toContain("1 day left");
  await page.getByRole("button", { name: /Switch to Vietnamese/ }).click();
  const vi = await send(page, "Còn bao nhiêu ngày nữa tới sự kiện đó?");
  await expect(vi).toContainText("Second hall");
  await expect(vi).toContainText("Còn 1 ngày");
  expect(count()).toEqual({ calls: 0, reads: 0 });
});
```

## Giới hạn và tiếp tục

- BLOCKED kiểm thử trực quan trên Vercel Preview. Yêu cầu HEAD đến URL nhánh của #63–69 đều chuyển HTTP 302 tới Vercel SSO. Trạng thái Vercel thành công không chứng minh UI đã được kiểm tra trên Preview.
- Chưa xác minh thiết bị vật lý, Safari, dữ liệu Neon, định vị thực hoặc dịch vụ AI trả phí. Không dùng cron hay khóa production. Chromium 158 chạy ngoài repo qua `PLAYWRIGHT_CHROMIUM_EXECUTABLE` do CDN trình duyệt trả 403. CI cài trình duyệt theo workflow.
- Principal cần lấy phần mới của #67 sau `a68a72c`, xác nhận lại sau thay đổi của Agent D và khi có môi trường phù hợp. Chỉ chuyển giao để review. Để hoàn tác, đóng #67 nếu chưa tích hợp hoặc bỏ hai tệp QA trong nhánh tích hợp. Không có migration.

## Lệnh kiểm tra

```sh
export CI=1 NEXT_TELEMETRY_DISABLED=1 EVENTLINK_AI_ENABLED=0 WATCH_CRON_ENABLED=0
npm ci --no-audit --no-fund
npm run lint
npm run typecheck
npm test
node --experimental-strip-types --test tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts
npm run build
npm run test:e2e -- tests/ui/sprint5-agent-a.spec.ts
npm run test:e2e
git diff --check origin/main...HEAD
```
