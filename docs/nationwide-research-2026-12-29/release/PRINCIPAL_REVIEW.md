# Principal integration — 29/12/2026 ICT

## Intake & duplicate review
- Agent A (#43): 65 candidates, 9 provinces; Agent B (#42): 72, 9 provinces; Agent C (#41): 75, 8 provinces. Together: 212 candidates / 26 provinces. All raw research stays in its per-agent folder for audit, not runtime data.
- The Agent D branch was checked; at the time of preparing this release it contained only the shared dispatch, no result artifact. Do not claim southern coverage until its result is pushed.
- All 212 occurrence keys are distinct across A/B/C. Same title is not enough to deduplicate: keep the Ninh Bình water-stage performance at 19:30 and 20:45, different Sơn La start waves, and Phú Thọ venues as separate research occurrences. Lào Cai localities and Gia Lai cities are distinct even when venue is unknown.
- Prior Principal catalog overlaps Agent A (Hoàn Kiếm, Văn Quán, Sóc Sơn) and Agent C (Bạch Đằng opening, midnight countdown, 3 evening music dates, international culture). Each overlapping public occurrence is represented only once. Replace the prior aggregate international culture and food dates with one 17:00–22:30 session per day so each day expires individually.
- Hold conflicting Tam Thanh (21:00/22:00) and Da Nang Concert #3 (19:30/20:00). Also hold all unreviewed source rights, unconfirmed dates, and ambiguous localities. Three Phú Thọ ministry reports and the Tây Hồ government news report are secondary publications, not original organizer links; keep in research until an eligible original notice or separate secondary-source catalog model exists.
- HanoiGo page headers showed a day-long placeholder; corroborated 20:00–00:10 and 18:00–00:15 against the 28/12 Government news publication. Văn Quán starts 21:30; Sóc Sơn starts 21:00. No invented price, attendance right, availability, artist identity or accessibility information.

## Released factual schedule
23 unique occurrences, including 11 music events, in Hà Nội, Đà Nẵng and Hưng Yên. Separate daily openings, dates and venues. Approved exact original municipal publication URLs are in sources.json and the read-only runtime list (manual catalog only). 2 bounded manifests for the operator importer.

Attribution and review basis:
- Da Nang city portal: QĐ 777/QĐ-UBND, Art. 25(6), source use with attribution. https://www.danang.gov.vn/documents/37638/164901/777.QD.UBND.signed.signed.signed.signed.signed.pdf
- HanoiGo official municipal portal: copyright policy distinguishes factual names/locations/dates from protected creative contents. https://hanoigo.hanoi.gov.vn/terms?doc=copyright ; automation prohibited under site terms. Independently checked city news schedule https://thanglong.baochinhphu.vn/ha-noi-to-chuc-chuoi-hoat-dong-chao-don-nam-moi-2027-103261228154431072.htm. Only normalized basic factual fields with direct source attribution, no text/images copied.
- Tan Thuan commune portal: original plan announcement footer requires source attribution; only factual times and venues. https://tanthuan.hungyen.gov.vn/san-sang-cho-le-don-bang-cong-nhan-lang-nghe-cay-canh-bach-thuan-va-trien-lam-cay-canh-mung-xuan-din-c2399.html
- Exact URLs granted only for factual schedule projection/import; no domain trust or live/automated collection. No paid/sales/booking/artist/access claims. All registry sources disabled. Cron and auto-discovery remain off.
- Production importer must use the reviewed commit, per-batch SHA-256 and exact disabled source IDs via the pre-existing guarded operator path. No automatic import on build or request. Set EVENTLINK_MANUAL_CATALOG_URLS=[] to revoke public manual listings, without deleting history. Unknown ends follow existing Vietnam-day fallback, not claimed as actual end times.
