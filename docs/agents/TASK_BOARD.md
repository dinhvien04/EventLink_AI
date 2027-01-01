# Bảng việc · Sprint 8

Đối chiếu GitHub ngày 31/12/2026. Owner là vai trò nêu trong issue hoặc phạm vi bàn giao, không xác nhận đã nhận việc. Dấu — nghĩa là chưa có liên kết xác minh hoặc không áp dụng. Ưu tiên ngoài nhãn issue là đề xuất triage.

| Task ID | Priority | Task | Owner | Status | Branch | PR | Dependencies | Last updated |
|---|---|---|---|---|---|---|---|---|
| S8-DATA | P0 | [Tự động hóa và rà 9 issue](SPRINT8_HANDOFF.md) | Backend | IN_REVIEW | feat/sprint8-data-automation | [#89](https://github.com/dinhvien04/EventLink_AI/pull/89) | Principal kiểm tra Preview và quyền nguồn | 01/01/2027 |
| DOC-75 | P1 | Tái cấu trúc docs và thêm kiểm tra offline | Tech Lead 2 | IN_REVIEW | refactor/documentation-cleanup | [#84](https://github.com/dinhvien04/EventLink_AI/pull/84) | Principal duyệt | 31/12/2026 |
| DB-83 | P1 | Code quan hệ địa điểm, nghệ sĩ và suất diễn | Chưa gán vai trò | DONE | feat/catalog-venues-artists-sessions | [#83](https://github.com/dinhvien04/EventLink_AI/pull/83) | Đã merge, activation tách riêng | 31/12/2026 |
| S7-A | P1 | Rà HOLD và tìm kiếm | A | DONE | feat/sprint7-data-intelligence | [#80](https://github.com/dinhvien04/EventLink_AI/pull/80) | #82 | 31/12/2026 |
| S7-B | P1 | Khám phá và lập kế hoạch | B | DONE | feat/sprint7-premium-experience | [#81](https://github.com/dinhvien04/EventLink_AI/pull/81) | #82 | 31/12/2026 |
| S7-INT | P0 | Phát hành Sprint 7 | Principal | DONE | principal/sprint7-integration | [#82](https://github.com/dinhvien04/EventLink_AI/pull/82) | #80, #81 | 31/12/2026 |
| [#71](https://github.com/dinhvien04/EventLink_AI/issues/71) | P1 | Xác nhận smoke đã đáp ứng toàn bộ issue trước khi đóng | A | TODO | qa/sprint6-production-readiness | [#76](https://github.com/dinhvien04/EventLink_AI/pull/76) | [Bằng chứng #78](https://github.com/dinhvien04/EventLink_AI/pull/78) | 31/12/2026 |
| [#70](https://github.com/dinhvien04/EventLink_AI/issues/70) | P1 | Phần còn lại sau dry-run tọa độ, concert đủ quyền | C | BLOCKED | feat/sprint6-map-api-recovery | [#77](https://github.com/dinhvien04/EventLink_AI/pull/77) | Quyền nguồn, duyệt từng suất | 31/12/2026 |
| TRIAGE-1 | P0 | Rà các issue mở cũ [#1](https://github.com/dinhvien04/EventLink_AI/issues/1), [#2](https://github.com/dinhvien04/EventLink_AI/issues/2), [#3](https://github.com/dinhvien04/EventLink_AI/issues/3), [#4](https://github.com/dinhvien04/EventLink_AI/issues/4) | Principal | TODO | — | — | Kiểm chứng quyền, API và giao diện theo từng tiêu chí | 31/12/2026 |
| TRIAGE-2 | P2 | Đối chiếu catalog và concert [#7](https://github.com/dinhvien04/EventLink_AI/issues/7), [#10](https://github.com/dinhvien04/EventLink_AI/issues/10), [#12](https://github.com/dinhvien04/EventLink_AI/issues/12) | Principal | BACKLOG | — | — | Tách phần đã phát hành khỏi tự động hóa chưa duyệt | 31/12/2026 |

BACKLOG là đề xuất. TODO là việc đã xác định. IN_PROGRESS cần bằng chứng như nhánh hoặc draft PR. BLOCKED cần ghi điều kiện gỡ chặn. IN_REVIEW chờ đánh giá. DONE cần bằng chứng hoàn tất. Việc đóng issue độc lập với merge PR.
