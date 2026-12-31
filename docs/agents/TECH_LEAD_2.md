# Tech Lead 2 · Documentation & project management

[Quy trình](README.md) · [Bảng việc](TASK_BOARD.md) · [Trạng thái](../PROJECT_STATUS.md)

| Trường | Bàn giao |
|---|---|
| Role | Tech Lead 2 · Documentation & project management |
| Current status | IN_REVIEW · Sprint 7.5 |
| Current branch | `refactor/documentation-cleanup` |
| Latest commit | [ddf75c4f782334990ad39b1ecabfb05ec04c9432](https://github.com/dinhvien04/EventLink_AI/commit/ddf75c4f782334990ad39b1ecabfb05ec04c9432) |
| Active PR | [#84](https://github.com/dinhvien04/EventLink_AI/pull/84) · Principal review |
| Assigned tasks | Tách tài liệu áp dụng khỏi lịch sử, bảo vệ dữ liệu và các consumer, kiểm tra offline. |
| Completed tasks | Đồng bộ main 872e071, sắp xếp 7 sprint, thêm chỉ mục và 6 file vai trò, ghép bốn prompt nghiên cứu vào một bảng phân vùng. |
| Pending tasks | Principal kiểm tra thay đổi đường dẫn bên ngoài repo và duyệt merge. |
| Blockers | Không có blocker local. Quyết định merge thuộc Principal. |
| Files owned | docs/, README.md, PROJECT_PLAN.md, scripts/check-docs.mjs, workflow, package.json và các tham chiếu liên quan. |
| Test results | 449 Node đạt, 12 Neon bỏ qua, 125/125 Playwright. Xem phạm vi dưới đây. |
| Dependencies | [Quan hệ catalog](../architecture/CATALOG_RELATIONS.md) đã tích hợp từ #83. Không yêu cầu bật tính năng. |
| Next actions | Đối chiếu head, CI và diff với main trước merge. Khi có thay đổi dữ liệu, chạy lại dry-run và đối chiếu theo từng file. |
| Last updated | 31/12/2026 · UTC+7 |

## Bàn giao #84

Latest commit là mốc đồng bộ trước khi ghi biên bản này. [Các commit của PR](https://github.com/dinhvien04/EventLink_AI/pull/84/commits) và [kết quả CI theo head](https://github.com/dinhvien04/EventLink_AI/pull/84/checks) cập nhật theo SHA. Đọc [mô tả PR](https://github.com/dinhvien04/EventLink_AI/pull/84) để đối chiếu kết luận cuối, tránh tự tham chiếu SHA của chính file.

| Chỉ số trong docs | Bàn giao 1230b88 | Main 872e071 | Nhánh #84 |
|---|---:|---:|---:|
| Tổng file | 126 | 127 | 151 |
| Markdown | 85 | 86 | 110 |
| Markdown ở gốc | 61 | 62 | 4 |
| JSON / CSV / JPG / SVG | 30 / 1 / 9 / 1 | 30 / 1 / 9 / 1 | 30 / 1 / 9 / 1 |

- 113 file chuyển vị trí so với main cập nhật, kiểm đếm bằng `git diff -M20% --name-status`. Không phát hiện file Markdown trùng toàn bộ. Gộp phần lặp của 4 prompt vùng vào [README nghiên cứu](../data/research/nationwide-research-2026-12-29/README.md), giữ đủ 34 mã, phạm vi và liên kết bằng chứng.
- Thay thế 110 tham chiếu cũ trong các file giữ lại, gồm 87 đích liên kết hoặc đường dẫn trong tài liệu và 23 đường dẫn, glob hoặc chú thích trong code và test. URL GitHub ghim phiên bản lịch sử vẫn trỏ đúng mốc cũ.
- Đã kiểm tra toàn bộ 41 file ngoài Markdown bằng SHA-256. Không đổi ID, quyền, trạng thái hoặc fixture nghiệp vụ. Giữ đường dẫn cố định Sprint 5–7. Không thay logic runtime.
- npm ci, lint, typecheck, build, Node theo Actions, Playwright, docs:check và git diff --check đạt. 0 liên kết nội bộ hỏng trong phạm vi bộ kiểm tra. Không quét website ngoài. Không xác nhận Neon opt-in hoặc PostgreSQL 0011 live.
- Cùng mốc UTC cho kết quả HOLD giống từng byte, 166 còn giữ, 0 READY_IMPORT. Dry-run discovery giữ nguyên 1 dead-letter chủ đích, 0 ghi catalog. Dry-run catalog SQLite nạp 69 lịch, không ghi live, mã 2 do 2 điểm còn chờ duyệt và 1 điểm cần kiểm tra độ chính xác. [Lệnh chạy](../testing/TESTING_GUIDE.md).
- Thông báo đường dẫn mới cho công cụ ngoài repo trước khi chuyển nhánh. Không merge main, đổi cấu hình, migration hoặc kích hoạt cron trong nhiệm vụ này.
