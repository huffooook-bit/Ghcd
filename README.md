# Mini Studio Server

Express + Postgres. Có: đăng nhập Roblox (OAuth 2.0 + PKCE xử lý ở server), lưu/mở map theo tài khoản, Toolbox (server gọi thẳng API Roblox), xuất `.rbxmx` và đưa model lên Roblox bằng Open Cloud.

## Triển khai lên Railway (ít bước nhất)
1. Đẩy thư mục này lên GitHub (`package.json` nằm ở thư mục gốc repo).
2. Railway → **New Project → Deploy from GitHub repo** → chọn repo.
3. Service → **Settings → Networking → Generate Domain**.
4. Trong file giao diện của bạn (host ở đâu tùy), sửa hằng số `API_BASE` thành `https://<domain>`.

Server cho phép mọi trang web gọi tới (CORS mở). Chưa cấu hình Roblox thì server cho **tài khoản khách** (ID ngẫu nhiên gắn với trình duyệt): vẫn lưu map, dùng Inventory và xuất được.

### Tùy chọn (làm khi muốn)
- **Đăng nhập Roblox thật:** tạo OAuth app ở Creator Dashboard (Redirect URL `https://<domain>/api/auth/roblox/callback`, scope `openid profile`) rồi điền Client ID/Secret vào `src/config.js`. Khi đã điền, tài khoản khách bị tắt.
- **Không mất dữ liệu khi deploy lại:** thêm **+ New → Database → PostgreSQL** rồi đặt biến `DATABASE_URL` = `${{Postgres.DATABASE_URL}}` (hoặc dán URL vào `config.js`). Hoặc gắn một Volume cho service (server tự dùng). Không làm thì map lưu trong file và sẽ mất mỗi lần deploy lại.

Kiểm tra: `https://<domain>/api/health` → `"ok":true`.

## Chạy thử trên máy
```
npm install
npm start
```
Railway tự đặt `DATABASE_URL` khi bạn thêm Postgres. Không có thì dữ liệu lưu vào `data/db.json` (chỉ để thử, Railway sẽ mất khi redeploy).

## API
Đăng nhập dùng token phiên dạng chuỗi ngẫu nhiên (không phải JWT), gửi qua header `Authorization: Bearer <token>`.

| Endpoint | Cần đăng nhập | Mô tả |
|---|---|---|
| `GET /api/auth/roblox/login?return_to=<url trang client>` | | Chuyển sang Roblox; xong quay về `return_to#session=<token>` (lỗi: `#auth_error=...`) |
| `GET /api/auth/me`, `POST /api/auth/logout` | ✔ | Thông tin tài khoản / đăng xuất |
| `GET /api/projects` | ✔ | `{ projects:[{id,name,createdAt,updatedAt}] }` |
| `POST /api/projects` `{name,tree}` | ✔ | Tạo mới (201); trùng tên thì ghi đè (200). Trả `{project}` |
| `GET /api/projects/:id` | ✔ | `{ project:{id,name,tree,...} }` |
| `PUT /api/projects/:id` `{name?,tree?}` | ✔ | Cập nhật (409 nếu đổi sang tên đã có) |
| `DELETE /api/projects/:id` | ✔ | Xóa |
| `GET /api/toolbox/search?keyword&category=models&limit&cursor` | | `{ items:[{id,name,creator,thumbnail}], nextCursor }` |
| `GET /api/toolbox/assets/:assetId[?include=xml]` | | Chi tiết + thumbnail; `xml` nếu asset ở dạng XML tải được |
| `GET/POST /api/toolbox/inventory`, `DELETE /api/toolbox/inventory/:assetId` | ✔ | Inventory riêng của tài khoản |
| `POST /api/export/rbxmx` `{name,tree}` | | Trả file `.rbxmx` |
| `POST /api/export/roblox` `{apiKey,creatorId,creatorType,displayName,description,tree}` | | Upload Model qua Open Cloud; `apiKey` không được lưu hay ghi log |

`tree` là mảng node của client: `{cls,name,props,part:{color,size,pos,rot,material,transparency,anchored,canCollide,shape},kids:[...]}`.

## Giới hạn đã biết
- Xuất `.rbxmx`: hỗ trợ Part/Wedge/CornerWedge/Ball/Cylinder, Model, Folder, Script, màu, vật liệu, kích thước, vị trí, xoay. MeshPart (meshId), Sky, Lighting, v.v. chưa được xuất; service (Workspace…) bị bỏ qua và lấy các object bên trong.
- Asset Toolbox dạng nhị phân `.rbxm` chưa chuyển sang XML được nên client dùng cấu trúc dự phòng.
- API key Open Cloud cần quyền `assets` (Read + Write) và IP của Railway không bị giới hạn.
