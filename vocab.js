// Quy ước:
// - "z": bớt / tăng / tiến / mở / lên
// - "m": giảm / xóa / lùi / đóng / xuống

const VOCAB_ENTRIES = [
  // ================= 1. ĐỘNG TỪ (80 từ) =================
  { code: "1a.0.z", label: "thêm / tăng", sign: "z", words: ["thêm", "tăng", "bớt"] },
  { code: "1a.1.z", label: "tạo mới / mở", sign: "z", words: ["tạo", "mở", "lưu"] },
  { code: "1a.1.m", label: "giảm / đóng", sign: "m", words: ["giảm", "đóng"] },
  { code: "1a.2.m", label: "sửa / xóa", sign: "m", words: ["sửa", "xóa"] },

  { code: "1b.0.z", label: "chạy / nhảy / lướt / đẩy", sign: "z", words: ["chạy", "nhảy", "lướt", "đẩy"] },
  { code: "1b.1.m", label: "dừng / kéo / xoay / đặt", sign: "m", words: ["dừng", "kéo", "xoay", "đặt"] },

  { code: "1c.0.z", label: "đọc / viết / gửi / nhận", sign: "z", words: ["đọc", "viết", "gửi", "nhận"] },
  { code: "1c.1.m", label: "gọi / kiểm / tra / nối", sign: "m", words: ["gọi", "kiểm", "tra", "nối"] },

  { code: "1d.0.z", label: "tính / đếm / lọc / ghép", sign: "z", words: ["tính", "đếm", "lọc", "ghép"] },
  { code: "1d.1.m", label: "tách / sắp / xếp / đổi", sign: "m", words: ["tách", "sắp", "xếp", "đổi"] },

  { code: "1e.0.z", label: "bắt / giữ / ném / đánh", sign: "z", words: ["bắt", "giữ", "ném", "đánh"] },
  { code: "1e.1.m", label: "thả / đỡ / né / chặn", sign: "m", words: ["thả", "đỡ", "né", "chặn"] },

  { code: "1f.0.z", label: "nhân / cộng / so / khớp", sign: "z", words: ["nhân", "cộng", "so", "khớp"] },
  { code: "1f.1.m", label: "chia / trừ", sign: "m", words: ["chia", "trừ"] },

  { code: "1g.0.z", label: "học / hiểu / nhớ / thử", sign: "z", words: ["học", "hiểu", "nhớ", "thử"] },
  { code: "1g.1.m", label: "quên / làm / chơi / nghỉ", sign: "m", words: ["quên", "làm", "chơi", "nghỉ"] },

  { code: "1h.0.z", label: "hiện / bật / mở khóa / tải", sign: "z", words: ["hiện", "bật", "mở khóa", "tải"] },
  { code: "1h.1.m", label: "ẩn / tắt / khóa / xuất", sign: "m", words: ["ẩn", "tắt", "khóa", "xuất"] },

  { code: "1i.0.z", label: "báo / hỏi / đáp / nhắc", sign: "z", words: ["báo", "hỏi", "đáp", "nhắc"] },
  { code: "1i.1.m", label: "cảnh / hướng / dẫn / gọi tên", sign: "m", words: ["cảnh", "hướng", "dẫn", "gọi tên"] },

  { code: "1j.0.z", label: "chờ / tiếp / tục / tiến / tới", sign: "z", words: ["chờ", "tiếp", "tục", "tiến", "tới"] },
  { code: "1j.1.m", label: "quay / lại / lùi", sign: "m", words: ["quay", "lại", "lùi"] },

  // ================= 2. TÍNH TỪ (80 từ) =================
  { code: "2a.0.z", label: "nhanh / gọn / dài / cao", sign: "z", words: ["nhanh", "gọn", "dài", "cao"] },
  { code: "2a.1.m", label: "chậm / ngắn / thấp / sâu", sign: "m", words: ["chậm", "ngắn", "thấp", "sâu"] },

  { code: "2b.0.z", label: "đúng / chuẩn / rõ / sáng", sign: "z", words: ["đúng", "chuẩn", "rõ", "sáng"] },
  { code: "2b.1.m", label: "sai / lệch / mờ / tối", sign: "m", words: ["sai", "lệch", "mờ", "tối"] },

  { code: "2c.0.z", label: "mạnh / nặng / cứng / chắc", sign: "z", words: ["mạnh", "nặng", "cứng", "chắc"] },
  { code: "2c.1.m", label: "yếu / nhẹ / mềm / lỏng", sign: "m", words: ["yếu", "nhẹ", "mềm", "lỏng"] },

  { code: "2d.0.z", label: "mới / sạch / đầy / kín", sign: "z", words: ["mới", "sạch", "đầy", "kín"] },
  { code: "2d.1.m", label: "cũ / bẩn / vơi / trống", sign: "m", words: ["cũ", "bẩn", "vơi", "trống"] },

  { code: "2e.0.z", label: "dễ / hay / tốt / ổn", sign: "z", words: ["dễ", "hay", "tốt", "ổn"] },
  { code: "2e.1.m", label: "khó / dở / xấu / hỏng", sign: "m", words: ["khó", "dở", "xấu", "hỏng"] },

  { code: "2f.0.z", label: "nhiều / đủ / lớn / rộng", sign: "z", words: ["nhiều", "đủ", "lớn", "rộng"] },
  { code: "2f.1.m", label: "ít / thiếu / nhỏ / hẹp", sign: "m", words: ["ít", "thiếu", "nhỏ", "hẹp"] },

  { code: "2g.0.z", label: "sớm / gấp / đều / chẵn / liên tục", sign: "z", words: ["sớm", "gấp", "đều", "chẵn", "liên tục"] },
  { code: "2g.1.m", label: "muộn / thong thả / lẻ", sign: "m", words: ["muộn", "thong thả", "lẻ"] },

  { code: "2h.0.z", label: "động / mượt / sắc / đậm", sign: "z", words: ["động", "mượt", "sắc", "đậm"] },
  { code: "2h.1.m", label: "tĩnh / giật / nhạt / trong", sign: "m", words: ["tĩnh", "giật", "nhạt", "trong"] },

  { code: "2i.0.z", label: "chung / chính / thật / đúng đắn", sign: "z", words: ["chung", "chính", "thật", "đúng đắn"] },
  { code: "2i.1.m", label: "riêng / phụ / giả / sai sót", sign: "m", words: ["riêng", "phụ", "giả", "sai sót"] },

  { code: "2j.0.z", label: "quen / gần / trên / trước", sign: "z", words: ["quen", "gần", "trên", "trước"] },
  { code: "2j.1.m", label: "lạ / xa / dưới / sau", sign: "m", words: ["lạ", "xa", "dưới", "sau"] },

  // ================= 3. DANH TỪ (80 từ) =================
  { code: "3a.0.z", label: "văn bản & cấu trúc file", sign: "z", words: ["từ", "chữ", "câu", "dòng", "bảng", "file", "thư mục", "tên"] },
  { code: "3b.0.z", label: "lập trình & logic", sign: "z", words: ["số", "biến", "hàm", "mã", "lỗi", "kết quả", "giá trị", "điều kiện"] },
  { code: "3c.0.z", label: "hệ thống & giao diện", sign: "z", words: ["máy", "chủ", "mạng", "đường dẫn", "cổng", "nút", "màn hình", "tiếng"] },
  { code: "3d.0.z", label: "chủ thể & vai trò", sign: "z", words: ["người", "nhóm", "đội", "bạn", "khách", "vai", "vị trí", "vai trò"] },
  { code: "3e.0.z", label: "thời gian & số lần", sign: "z", words: ["thời gian", "lúc", "ngày", "giờ", "giây", "lượt", "lần", "bước"] },
  { code: "3f.0.z", label: "không gian & vị trí", sign: "z", words: ["nơi", "chỗ", "vùng", "hướng", "góc", "cạnh", "giữa", "đầu"] },
  { code: "3g.0.z", label: "vật thể & hình khối", sign: "z", words: ["vật", "khối", "điểm", "đường", "mặt", "lớp", "khung", "mẫu"] },
  { code: "3h.0.z", label: "lực & chuyển động", sign: "z", words: ["lực", "tốc độ", "mức", "giới hạn", "nhịp", "đà", "sức", "hướng đi"] },
  { code: "3i.0.z", label: "quy tắc & phân loại", sign: "z", words: ["quy tắc", "cách", "kiểu", "dạng", "loại", "mục", "phần", "danh sách"] },
  { code: "3j.0.z", label: "dữ liệu & trạng thái", sign: "z", words: ["tin", "báo cáo", "dữ liệu", "nội dung", "ý", "thông tin", "trạng thái", "bản"] },

  // ================= 4. TRẠNG TỪ (40 từ) =================
  { code: "4a.0.z", label: "mức độ cao / hoàn toàn", sign: "z", words: ["rất", "quá", "cực", "khá", "đủ", "hoàn toàn"] },
  { code: "4a.1.m", label: "mức độ nhẹ / vừa", sign: "m", words: ["hơi", "vừa"] },

  { code: "4b.0.z", label: "tần suất cao / đang diễn ra", sign: "z", words: ["luôn", "thường", "hay", "đang"] },
  { code: "4b.1.m", label: "tần suất thấp / đã / chưa", sign: "m", words: ["thỉnh thoảng", "hiếm khi", "chưa", "đã"] },

  { code: "4c.0.z", label: "nhanh / ngay / đột ngột", sign: "z", words: ["sẽ", "ngay", "lập tức", "bất ngờ", "đột ngột", "mãi"] },
  { code: "4c.1.m", label: "từ từ / dần", sign: "m", words: ["dần", "từ từ"] },

  { code: "4d.0.z", label: "cách thức chuẩn / mượt / gọn", sign: "z", words: ["khéo", "chuẩn xác", "rõ ràng", "gọn gàng", "trơn tru", "nhịp nhàng", "bình tĩnh", "thẳng"] },

  { code: "4e.0.z", label: "bổ sung / lặp lại / gộp", sign: "z", words: ["thêm", "lại", "nữa", "cả", "đều"] },
  { code: "4e.1.m", label: "bớt / dừng / tách", sign: "m", words: ["bớt đi", "thôi", "riêng ra"] },

  // ================= 5. ĐẠI TỪ, GIỚI TỪ, LIÊN TỪ (20 từ) =================
  { code: "5a.0.z", label: "đại từ", sign: "z", words: ["tôi", "bạn", "nó", "họ", "ta", "mình", "đây", "đó"] },
  { code: "5b.0.z", label: "giới từ", sign: "z", words: ["trong", "ngoài", "trên", "dưới", "với", "của", "cho", "từ"] },
  { code: "5c.0.z", label: "liên từ", sign: "z", words: ["và", "hoặc", "nhưng", "nếu", "thì", "vì", "nên", "để"] },

  // ================= 6. SỐ ĐẾM & MỨC LƯỢNG (40 từ) =================
  { code: "6a.0.z", label: "số đếm / chữ số", sign: "z", words: ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín", "mười", "vài", "mấy"] },
  { code: "6b.1.m", label: "mức ít / nhỏ / nhẹ", sign: "m", words: ["ít", "nhỏ", "bé", "tí", "chút", "xíu", "nhẹ", "sơ", "thấp"] },
  { code: "6c.0.z", label: "mức nhiều / lớn / mạnh", sign: "z", words: ["nhiều", "lớn", "to", "khủng", "mạnh", "cực", "quá", "cao"] },
  { code: "6d.0.z", label: "toàn bộ / tất cả", sign: "z", words: ["tất cả", "toàn bộ", "hết", "sạch", "mọi", "full", "all"] },
];

module.exports = { VOCAB_ENTRIES };
