// Secondary reports are schedule facts only; never organizer or ticket authority.
export const reviewedSecondaryScheduleUrls = [
  "https://bvhttdl.gov.vn/tphcm-to-chuc-cho-hoa-xuan-tren-ben-duoi-thuyen-tet-dinh-mui-2027-20260228171222335.htm",
  "https://bvhttdl.gov.vn/david-larible---vua-he-the-gioi-sap-toi-viet-nam-bieu-dien-20260228171222283.htm",
  "https://sovhtt.langson.gov.vn/tin-tuc-su-kien/tin-hoat-dong/tinh-lang-son-soi-noi-cac-hoat-dong-mung-dang-mung-xuan-dinh-mui-va-le-hoi-den-ky-cung-den-ta-phu-nam-2027.html",
  "https://bvhttdl.gov.vn/thanh-pho-quang-ninh-to-chuc-chuoi-hoat-dong-quy-mo-lon-chao-nam-moi-2027-va-tet-dinh-mui-20260228171222475.htm",
  "https://bvhttdl.gov.vn/mo-rong-trai-nghiem-voi-mo-hinh-festival-concert-quy-mo-lon-20260228171222487.htm",
  "https://tphcm.baochinhphu.vn/duong-hoa-thanh-pho-tet-dinh-mui-nam-2027-dien-ra-trong-9-ngay-101261221171353972.htm",
  "https://tphcm.baochinhphu.vn/to-chuc-chuoi-hoat-dong-don-chao-tet-duong-lich-nam-2027-101261204151550234.htm",
  "https://baochinhphu.vn/dong-nai-chao-nam-moi-2027-voi-dai-tiec-am-nhac-anh-sang-va-cong-nghe-102261228102831161.htm",
  "https://baocantho.com.vn/chuoi-hoat-dong-le-hoi-van-hoa-song-nuoc-va-chao-nam-moi-2027-gop-phan-quang-ba-tp-can-tho-nang-dong-a225294.html"
] as const;
// Exact manually reviewed public schedule URLs; never crawler or ticket authority.
export const reviewedScheduleUrls = [
  ...reviewedSecondaryScheduleUrls,
  "https://vpubnd.daklak.gov.vn/CMS/Content/VanBan/2026/11.2026/3738_Q%C4%90_UBND_de%20an.pdf",
  "https://dinhlap.langson.gov.vn/upload/105425/20261209/492__Ke_hoach_to_chuc_cac_hoat_dong_mung_dang_mung_xuan_Dinh_Mui_2027__1__eeb16.pdf",
  "https://dienbien.gov.vn/vi/bai-viet/thong-cao-bao-chi-le-hoi-hoa-anh-dao-tinh-dien-bien-nam-2027-054531530",
  "https://dienbien.gov.vn/vi/bai-viet/vpub---lan-toa-hinh-anh-dien-bien-qua-giai-tien-phong-marathon",
  "https://vpubnd.daklak.gov.vn/thong-cao-bao-chi-le-hoi-ca-phe-buon-ma-thuot-lan-thu-10-nam-2027-18863.html",
  "https://langson.gov.vn/bai-viet/lang-son-to-chuc-le-hoi-hoa-ao-va-uong-hoa-xuan-xu-lang-nam-2027",
  "https://hanoigo.hanoi.gov.vn/en/event/gom-show",
  "https://danang.gov.vn/web/dng/-/cong-bo-chuoi-hoat-dong-le-hoi-chao-nam-moi-2027",
  "https://danang.gov.vn/web/dng/-/da-nang-to-chuc-le-hoi-chao-nam-moi-2027",
  "https://danang.gov.vn/web/dng/van-ban-chi-dao-ho-tro-phap-ly/-/to-chuc-2-diem-ban-phao-hoa-ky-niem-30-nam-ngay-thanh-pho-da-nang-truc-thuoc-trung-uong",
  "https://hanoigo.hanoi.gov.vn/event/chuong-trinh-countdown-chao-nam-moi-2027",
  "https://hanoigo.hanoi.gov.vn/event/chuong-trinh-nghe-thuat-chao-nam-moi-2027",
  "https://hanoigo.hanoi.gov.vn/event/heineken-countdown-2027-ha-noi-toa-sang",
  "https://hanoigo.hanoi.gov.vn/event/le-hoi-chao-don-nam-moi-hanoi-countdown-2027",
  "https://tanthuan.hungyen.gov.vn/san-sang-cho-le-don-bang-cong-nhan-lang-nghe-cay-canh-bach-thuan-va-trien-lam-cay-canh-mung-xuan-din-c2399.html"
] as const;
