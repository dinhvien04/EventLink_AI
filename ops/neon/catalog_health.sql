-- SELECT only. Manual release snapshot, default exact-URL policy (no env override).
-- Keep the URL / evidence-type pairs aligned with reviewed-schedule-urls.ts.
-- For a projection replace now() with a timestamptz literal including its offset.
WITH clock AS (SELECT now() AS at),
approved(url, proof) AS (VALUES
  ('https://vpubnd.daklak.gov.vn/CMS/Content/VanBan/2026/11.2026/3738_Q%C4%90_UBND_de%20an.pdf', 'official_organizer'),
  ('https://bvhttdl.gov.vn/tphcm-to-chuc-cho-hoa-xuan-tren-ben-duoi-thuyen-tet-dinh-mui-2027-20260228171222335.htm', 'secondary'),
  ('https://bvhttdl.gov.vn/david-larible---vua-he-the-gioi-sap-toi-viet-nam-bieu-dien-20260228171222283.htm', 'secondary'),
  ('https://dinhlap.langson.gov.vn/upload/105425/20261209/492__Ke_hoach_to_chuc_cac_hoat_dong_mung_dang_mung_xuan_Dinh_Mui_2027__1__eeb16.pdf', 'official_organizer'),
  ('https://sovhtt.langson.gov.vn/tin-tuc-su-kien/tin-hoat-dong/tinh-lang-son-soi-noi-cac-hoat-dong-mung-dang-mung-xuan-dinh-mui-va-le-hoi-den-ky-cung-den-ta-phu-nam-2027.html', 'secondary'),
  ('https://dienbien.gov.vn/vi/bai-viet/thong-cao-bao-chi-le-hoi-hoa-anh-dao-tinh-dien-bien-nam-2027-054531530', 'official_organizer'),
  ('https://dienbien.gov.vn/vi/bai-viet/vpub---lan-toa-hinh-anh-dien-bien-qua-giai-tien-phong-marathon', 'official_organizer'),
  ('https://bvhttdl.gov.vn/thanh-pho-quang-ninh-to-chuc-chuoi-hoat-dong-quy-mo-lon-chao-nam-moi-2027-va-tet-dinh-mui-20260228171222475.htm', 'secondary'),
  ('https://bvhttdl.gov.vn/mo-rong-trai-nghiem-voi-mo-hinh-festival-concert-quy-mo-lon-20260228171222487.htm', 'secondary'),
  ('https://vpubnd.daklak.gov.vn/thong-cao-bao-chi-le-hoi-ca-phe-buon-ma-thuot-lan-thu-10-nam-2027-18863.html', 'official_organizer'),
  ('https://tphcm.baochinhphu.vn/duong-hoa-thanh-pho-tet-dinh-mui-nam-2027-dien-ra-trong-9-ngay-101261221171353972.htm', 'secondary'),
  ('https://langson.gov.vn/bai-viet/lang-son-to-chuc-le-hoi-hoa-ao-va-uong-hoa-xuan-xu-lang-nam-2027', 'official_organizer'),
  ('https://hanoigo.hanoi.gov.vn/en/event/gom-show', 'official_organizer'),
  ('https://danang.gov.vn/web/dng/-/cong-bo-chuoi-hoat-dong-le-hoi-chao-nam-moi-2027', 'official_organizer'),
  ('https://tanthuan.hungyen.gov.vn/san-sang-cho-le-don-bang-cong-nhan-lang-nghe-cay-canh-bach-thuan-va-trien-lam-cay-canh-mung-xuan-din-c2399.html', 'official_organizer'),
  ('https://hanoigo.hanoi.gov.vn/event/heineken-countdown-2027-ha-noi-toa-sang', 'official_organizer'),
  ('https://danang.gov.vn/web/dng/-/da-nang-to-chuc-le-hoi-chao-nam-moi-2027', 'official_organizer'),
  ('https://hanoigo.hanoi.gov.vn/event/le-hoi-chao-don-nam-moi-hanoi-countdown-2027', 'official_organizer'),
  ('https://hanoigo.hanoi.gov.vn/event/chuong-trinh-nghe-thuat-chao-nam-moi-2027', 'official_organizer'),
  ('https://hanoigo.hanoi.gov.vn/event/chuong-trinh-countdown-chao-nam-moi-2027', 'official_organizer'),
  ('https://danang.gov.vn/web/dng/van-ban-chi-dao-ho-tro-phap-ly/-/to-chuc-2-diem-ban-phao-hoa-ky-niem-30-nam-ngay-thanh-pho-da-nang-truc-thuoc-trung-uong', 'official_organizer'),
  ('https://tphcm.baochinhphu.vn/to-chuc-chuoi-hoat-dong-don-chao-tet-duong-lich-nam-2027-101261204151550234.htm', 'secondary'),
  ('https://baochinhphu.vn/dong-nai-chao-nam-moi-2027-voi-dai-tiec-am-nhac-anh-sang-va-cong-nghe-102261228102831161.htm', 'secondary'),
  ('https://baocantho.com.vn/chuoi-hoat-dong-le-hoi-van-hoa-song-nuoc-va-chao-nam-moi-2027-gop-phan-quang-ba-tp-can-tho-nang-dong-a225294.html', 'secondary')
), schedules AS (
  SELECT s.id AS source_id, e.id, e.category, e.starts_at, e.ends_at, c.at,
    coalesce(e.ends_at, ((e.starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + 1)::timestamp
      AT TIME ZONE 'Asia/Ho_Chi_Minh') AS cutoff
  FROM approved a
  JOIN public.workspace_concert_sources s ON s.url = a.url AND s.kind = 'event'
  CROSS JOIN clock c
  LEFT JOIN public.workspace_catalog_imports i ON i.source_id = s.id AND i.observed_at <= c.at
  LEFT JOIN public.workspace_events e ON e.id = i.event_id AND e.official_url = s.url
    AND EXISTS (SELECT 1 FROM public.workspace_evidence p
      WHERE p.event_id = e.id AND p.url = s.url AND p.claim = 'event_identity'
        AND p.source_type = a.proof AND p.retrieved_at <= c.at)
), counts AS (
  SELECT coalesce(source_id, 'ALL') AS source,
    count(DISTINCT id) FILTER (WHERE cutoff > at) AS visible,
    count(DISTINCT id) FILTER (WHERE cutoff > at + interval '24 hours') AS remaining_24h,
    count(DISTINCT id) FILTER (WHERE cutoff > at + interval '72 hours') AS remaining_72h,
    count(DISTINCT id) FILTER (WHERE cutoff > at AND category = 'concert') AS concerts,
    count(DISTINCT id) FILTER (WHERE cutoff > at AND ends_at IS NULL) AS missing_end,
    count(DISTINCT id) FILTER (WHERE cutoff > at AND ends_at IS NULL AND category = 'concert') AS concert_missing_end,
    count(DISTINCT id) FILTER (WHERE cutoff IS NULL) AS undated,
    min(cutoff) FILTER (WHERE cutoff > at) AT TIME ZONE 'Asia/Ho_Chi_Minh' AS next_expiry_ict,
    max(cutoff) AT TIME ZONE 'Asia/Ho_Chi_Minh' AS last_expiry_ict
  FROM schedules GROUP BY ROLLUP(source_id)
)
SELECT (SELECT at AT TIME ZONE 'Asia/Ho_Chi_Minh' FROM clock) AS as_of_ict, counts.*,
  CASE WHEN visible = 0 THEN 'EMPTY'
       WHEN remaining_24h = 0 THEN 'DEPLETES_24H'
       WHEN remaining_72h = 0 THEN 'DEPLETES_72H'
       ELSE 'OK' END AS alert
FROM counts ORDER BY (source = 'ALL') DESC, last_expiry_ict, source;
