# Sprint 5 · Agent C

Nhánh `feat/sprint5-data-engine`, phụ thuộc PR #60 tại `735f462de2420a777610d8303d266d24d8663aa7`. Không merge trước PR nền.

## Preview và quota

Principal xác nhận log #60 ghi catalog_disabled và database_config. Cần đặt riêng scope Preview với EVENTLINK_CATALOG_DB_FIRST_ENABLED=1, WORKSPACE_DB_PROVIDER=neon và WORKSPACE_RUNTIME_DATABASE_URL cho role tối thiểu ở DB test. Không dùng URL production. [Fixture V4](AGENT_C_V4_HANDOFF.md) không cần URL thật. Không thay cấu hình hoặc bật cron.

Tám truy vấn mỗi ngày, luân phiên đủ 34 tỉnh trong bảy ngày. Tháng hiện tại và kế tiếp theo ngày Việt Nam. Có kiểm tra hạn sự kiện trước khi nhận. Giữ cache tìm kiếm 5 phút, hạn 120/ngày, 600 tự động và 2.400 tương tác trong 3.000 lượt/tháng UTC. Bổ sung điều kiện trước khi dùng provider thật cho discovery tự động. Operator kiểm tra gói và trừ phần sử dụng ngoài hệ thống, đặt EVENTLINK_AUTO_DISCOVERY_ACCOUNT_LIMITS dạng JSON có checkedAt ISO UTC mili giây tháng hiện tại, tavily và exa là trần nguyên dương cho tổng lượt của ứng dụng tháng đó. Thiếu xác minh thì không chạy provider đó. Trần thấp hơn không tự cấp phép chuyển Exa. Không có số dư tài khoản thật trong fixture.

Đã kiểm tra 29 test discovery, quota, retry và dead-letter. Đang triển khai kiểm duyệt lịch, API bản đồ và nghiên cứu.
