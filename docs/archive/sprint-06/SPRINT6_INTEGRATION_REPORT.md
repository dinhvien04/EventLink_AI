# Tích hợp Sprint 6 · #78

Base 35c1466f73b8ab8233d8ec029c74a62923084436. Commit ghép ccced435919c82a26869ad0cf8a5819c38b5cf7d có main và bốn head làm cha. 15 commit, bốn tập file độc lập, không conflict. Không cherry-pick lại thay đổi cũ. Giữ V4, giới hạn bản đồ và nguồn lịch của #73.

| PR | Commit đã rà theo thứ tự | Actions của head | Kết luận |
|---|---|---|---|
| #74 B | 5374b03, 48741b4, 350b076, 7fd046b | 52911143289 PASS | Cụm ghim, lọc địa danh, khung nhìn, GPS theo thao tác |
| #75 D | 8e0f194, edd2dcb, c0e8671 | 52911075473 PASS | Ngữ cảnh trợ lý và HOLD, không phát hành lô |
| #76 A | 1c1a74e, b68895c, 16a76ea, f4afa2c | 52911070044 PASS | Bổ sung nhận dạng hostname Preview thực trong #78 |
| #77 C | 6fb9cd0, 8910d7d, 8791e1a, f669ff2 | 52911944367 PASS | Bbox bao biên, phân trang, giới hạn đồng thời, chẩn đoán, dry-run |

Node 24.24.0, npm ci --no-audit --no-fund, lint, typecheck, build, git diff --check đạt. npm test 168 đạt, có giao với bộ CI. Lệnh Node theo workflow đạt 435, bỏ qua 12 Neon opt-in. Playwright Chromium 112/112. C báo 12 Neon riêng đạt, không tính vào số chạy local. Đã tái hiện lỗi Unsupported deployment, sửa allowlist cho hash 9 ký tự đúng project và thêm ca sai chủ, sai hash, sai môi trường. Bổ sung lỗi cưỡng bức ở ledger xác nhận rollback dữ kiện và bằng chứng, thử lại chỉ thêm một lần.

Kiểm tra bảo mật tập trung vào diff. Map dùng POST JSON, guard origin, truy vấn tham số, cursor không chứa tọa độ, chặn limit trên 20, log nhãn cố định, 429 theo instance. Không coi giới hạn đồng thời là giới hạn toàn cụm. Không gửi vị trí thiết bị. Không đưa URL đăng nhập hoặc link truy cập tạm vào log.

## Đối soát

- [124/124](SPRINT6_HOLD_REVIEW.md) gồm 112 thể thao, 10 triển lãm, 2 văn hóa. 121 thiếu quyền, 3 thiếu xác minh. 0 trùng xác nhận, 0 hết hạn hay hủy được xác nhận, 0 đủ nhập, còn HOLD 124. Tách trận theo giải và mã, đối chiếu 665 hồ sơ cũ, 76 dòng batch và 69 lịch Neon.
- [42 concert](SPRINT6_NEW_CONCERTS.md) gồm 11 chờ quyền, 29 chưa xác minh, 2 thiếu giờ. 0 đủ nhập. Tổng 166 HOLD. ready-import rỗng. Không nhập lịch.
- Chạy dry-run trên 7 batch, 69 ID. Hồ sơ gốc của B trả mã 2 như dự kiến, 2 chờ duyệt, 1 cần kiểm tra độ chính xác, 10 ODbL chờ quyền, 53 thiếu điểm. Hai điểm đã được duyệt riêng sau đó. Không sửa lịch sử bằng chứng đầu vào.
- Neon cô lập chạy 0009 trên schema mới trong savepoint, kiểm tra index và grants rồi rollback không để lại schema. Chạy lại 0009 trên schema có sẵn. Thử 2 điểm, replay thêm 0, rollback về 0. Sau xác minh mới ghi 2 điểm vào DB Preview.

Kết quả GitHub Actions cuối và bằng chứng production nằm trong [biên bản PR #78](https://github.com/dinhvien04/EventLink_AI/pull/78). Luôn kiểm tra head SHA trước khi merge.
