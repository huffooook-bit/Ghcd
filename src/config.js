// TÙY CHỌN: không điền gì vẫn chạy (dùng tài khoản khách). Điền để bật đăng nhập Roblox thật.
// Nếu Railway có đặt biến cùng tên thì biến đó được ưu tiên.

// Lấy ở Creator Dashboard > OAuth 2.0 Apps (xem README)
export const ROBLOX_CLIENT_ID = process.env.ROBLOX_CLIENT_ID || "";
export const ROBLOX_CLIENT_SECRET = process.env.ROBLOX_CLIENT_SECRET || "";

// Địa chỉ kết nối Postgres (tùy chọn). Để trống = lưu vào file, sẽ mất dữ liệu mỗi lần deploy lại.
export const DATABASE_URL = process.env.DATABASE_URL || "";
