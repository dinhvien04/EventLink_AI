# Kiểm thử từ gốc repository

Node.js 24. Không cấp credential production. [Workflow](../../.github/workflows/eventlink-ci.yml) xác định bộ bắt buộc. `npm test` riêng chỉ bao phủ một phần.

```sh
npm ci
npm run docs:check
npm run lint
npm run typecheck
node --experimental-strip-types --test tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts
node --test tests/workspace/source-review.test.mjs
npm run build
npx playwright install chromium
npm run test:e2e
git diff --check
```

Kiểm tra tài liệu dùng Git và Node, không tải URL ngoài. Khi gặp lỗi đường dẫn, so khớp chữ hoa thường, file đích và neo Markdown. Các đường dẫn tạo động vẫn cần kiểm thử thực tế.

## Tái tạo Sprint 7

```sh
node --experimental-strip-types scripts/review-holds.ts 2026-12-31T06:30:00.000Z > /tmp/review-s7.json
cmp /tmp/review-s7.json docs/data/sprint7/review.json
node scripts/validate-source-review.mjs docs/data/source-review/vietnam-2026-12-29.json
node --experimental-strip-types scripts/dry-run-discovery.ts
node --experimental-strip-types scripts/dry-run-catalog.ts docs/data/sprint6/venues-verified.json docs/data/sprint6/ready-import.json
```

Đối chiếu [kỳ vọng](REGRESSION.md). Lệnh cuối có thể trả mã 2 vì hồ sơ gốc còn chờ duyệt. Không tự coi mọi mã 2 là thành công. Đọc counts và liveWrites. Không dùng importer production để thử nghiệm.
