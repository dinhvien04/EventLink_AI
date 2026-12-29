// Secondary reports are schedule facts only; never organizer or ticket authority.
export const reviewedSecondaryScheduleUrls = [
  "https://tphcm.baochinhphu.vn/to-chuc-chuoi-hoat-dong-don-chao-tet-duong-lich-nam-2027-101261204151550234.htm",
  "https://baochinhphu.vn/dong-nai-chao-nam-moi-2027-voi-dai-tiec-am-nhac-anh-sang-va-cong-nghe-102261228102831161.htm",
  "https://baocantho.com.vn/chuoi-hoat-dong-le-hoi-van-hoa-song-nuoc-va-chao-nam-moi-2027-gop-phan-quang-ba-tp-can-tho-nang-dong-a225294.html"
] as const;
// Exact manually reviewed public schedule URLs; never crawler or ticket authority.
export const reviewedScheduleUrls = [
  ...reviewedSecondaryScheduleUrls,
  "https://danang.gov.vn/web/dng/-/cong-bo-chuoi-hoat-dong-le-hoi-chao-nam-moi-2027",
  "https://danang.gov.vn/web/dng/-/da-nang-to-chuc-le-hoi-chao-nam-moi-2027",
  "https://danang.gov.vn/web/dng/van-ban-chi-dao-ho-tro-phap-ly/-/to-chuc-2-diem-ban-phao-hoa-ky-niem-30-nam-ngay-thanh-pho-da-nang-truc-thuoc-trung-uong",
  "https://hanoigo.hanoi.gov.vn/event/chuong-trinh-countdown-chao-nam-moi-2027",
  "https://hanoigo.hanoi.gov.vn/event/chuong-trinh-nghe-thuat-chao-nam-moi-2027",
  "https://hanoigo.hanoi.gov.vn/event/heineken-countdown-2027-ha-noi-toa-sang",
  "https://hanoigo.hanoi.gov.vn/event/le-hoi-chao-don-nam-moi-hanoi-countdown-2027",
  "https://tanthuan.hungyen.gov.vn/san-sang-cho-le-don-bang-cong-nhan-lang-nghe-cay-canh-bach-thuan-va-trien-lam-cay-canh-mung-xuan-din-c2399.html"
] as const;
