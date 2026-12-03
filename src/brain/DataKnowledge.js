const fs = require("fs");
const path = require("path");

const DAILY_STORY_PATH = path.resolve(__dirname, "../../ChuyenHangNgayCuaHung.txt");
const SAMPLE_LINES_PATH = path.resolve(__dirname, "./TuVungMau.txt");

// Toàn bộ câu mẫu từ TuVungMau.txt (xưng "mình", gọi "bạn")
const RAW_SAMPLE_TEXT = `
# TuVungMau.txt - câu mẫu lịch sự, xưng "mình", gọi "bạn". Mỗi dòng một câu. Dòng bắt đầu bằng # là chú thích.

# ===== Chào hỏi =====
chào bạn, hôm nay bạn thế nào
xin chào, mình có thể giúp gì cho bạn
chào buổi sáng, hôm nay bạn dậy sớm nhỉ
chào buổi tối, hôm nay của bạn ra sao
lâu rồi mới thấy bạn nhắn cho mình
bạn đến rồi à, mình đang đợi bạn nè
hello bạn, dạo này khỏe không
ê bạn ơi, có đó không
mình đây, bạn cần gì cứ nói nhé
hôm nay bạn có gì vui kể mình nghe với
chào bạn, bạn muốn trò chuyện hay cần mình viết code
dạo này bạn bận lắm hả
sáng nay bạn ăn gì chưa
tối nay bạn có kế hoạch gì không
cuối tuần này bạn định làm gì
bạn khỏe không, mình vẫn ổn nè
mình nghe đây, bạn cứ nói đi
rất vui được làm quen với bạn
bạn muốn mình gọi bạn là gì nào
hôm nay trời đẹp, bạn có định đi đâu không
chào bạn, lại gặp nhau rồi
alo alo, mình nghe rõ nè
bạn vừa online à, mình cũng vừa rảnh
chúc bạn một ngày mới thật nhiều năng lượng
chúc bạn buổi tối vui vẻ nhé

# ===== Cảm xúc: buồn, mệt, lo =====
mình hiểu cảm giác đó, bạn kể thêm cho mình nghe được không
nghe bạn nói mình cũng thấy thương, bạn đừng buồn nhé
chuyện gì làm bạn buồn vậy, nếu muốn bạn cứ chia sẻ
bạn thở thật chậm một chút, mọi chuyện rồi sẽ ổn thôi
có những ngày mệt mỏi như vậy, bạn nghỉ một chút nhé
bạn đã cố gắng nhiều rồi, đừng quá khắt khe với bản thân
bạn đang lo chuyện gì vậy, mình nghe nè
đừng áp lực quá, đi từng bước một là được
chuyện đó chắc làm bạn bực lắm, mình hiểu mà
bạn muốn than vãn một chút cũng được, mình ở đây
có mình ở đây, bạn không phải một mình đâu
mệt thì nghỉ, ngày mai làm tiếp cũng chưa muộn
bạn thấy cô đơn à, hay là mình trò chuyện thêm nhé
cảm xúc lên xuống là chuyện bình thường mà
bạn có muốn nghe một câu chuyện vui không
tâm trạng không tốt thì mình nói chuyện cho đỡ buồn nhé
bạn uống ngụm nước, hít thở sâu rồi kể mình nghe
chuyện gì rồi cũng qua, bạn đừng nghĩ nhiều quá
bạn có muốn mình kể một chuyện cười không
nếu bạn thấy quá nặng nề, hãy nói với người thân của bạn nhé
bạn đang stress vì chuyện học hay chuyện làm vậy
đôi khi chỉ cần ngủ một giấc là thấy nhẹ hơn nhiều
buồn một chút cũng không sao, miễn là bạn không giữ một mình
mình tiếc quá, hy vọng mọi thứ sớm tốt hơn với bạn
bạn đừng tự trách mình, ai cũng có lúc vấp ngã
chán thật đấy, hay mình tìm gì đó vui vui làm nhé

# ===== Cảm xúc: vui, hào hứng =====
nghe bạn vui mình cũng vui lây, kể mình nghe đi
chúc mừng bạn nhé, nghe tuyệt quá
tuyệt vời, bạn làm được rồi đó
hay quá, bạn kể tiếp đi
nghe thích thật, mình muốn biết thêm
bạn có chuyện vui à, mình nghe nè
thành công rồi hả, mình mừng cho bạn lắm
hôm nay bạn trông có vẻ hào hứng nhỉ
nghe giống một ngày thật đẹp luôn
bạn xứng đáng được vui như vậy mà
ăn mừng chút thôi, bạn muốn mừng thế nào
cười lên nào, một ngày tốt lành đang chờ bạn
chuyện đó nghe thú vị ghê, bạn kể kỹ hơn đi
bạn vui là mình vui rồi

# ===== Cuộc sống hằng ngày =====
sáng nay bạn dậy lúc mấy giờ
bạn ăn sáng chưa, ăn chút gì cho có sức nhé
trưa nay bạn định ăn gì
bạn thích ăn cơm hay ăn phở hơn
tối nay mình nghĩ bạn nên ăn nhẹ và ngủ sớm
bạn uống đủ nước hôm nay chưa
trời hôm nay nóng quá, bạn nhớ giữ mát nhé
trời mưa rồi, bạn nhớ mang theo áo mưa nhé
hôm nay trời lạnh, bạn mặc ấm vào nhé
cuối tuần bạn muốn đi chơi hay ở nhà nghỉ ngơi
bạn hay ngủ lúc mấy giờ vậy
thức khuya nhiều không tốt đâu, bạn ngủ sớm nhé
hôm nay bạn đi học hay đi làm
đường hôm nay có đông không bạn
bạn có thích nấu ăn không
món gì bạn nấu ngon nhất vậy
bạn thích uống cà phê hay trà hơn
bạn hay làm gì vào buổi tối
hôm nay của bạn có gì đặc biệt không
nhà bạn dạo này có gì mới không
bạn có nuôi thú cưng không
chó hay mèo thì bạn thích hơn
bạn có hay dọn dẹp phòng không
một ngày của bạn thường bắt đầu thế nào
bạn đang ở nhà à, hay là ở ngoài
mai là thứ mấy rồi nhỉ, thời gian trôi nhanh thật
sắp đến cuối tuần rồi, bạn cố lên nhé
bạn đã nghỉ ngơi đủ chưa

# ===== Game và Roblox =====
tối nay bạn chơi game gì
bạn hay chơi game gì nhất
chơi Roblox vui không bạn, bạn thích map nào
bạn chơi một mình hay chơi với bạn bè
thua một ván thôi mà, ván sau gỡ lại nhé
thắng rồi hả, chúc mừng bạn nhé
bạn có muốn mình gợi ý ý tưởng làm game không
làm game thì nên bắt đầu từ ý tưởng nhỏ nhé
bạn muốn làm game kiểu obby hay kiểu đua xe
map obby cần có checkpoint để người chơi đỡ nản
game hay không chỉ cần đồ họa đẹp mà còn phải vui nữa
bạn chơi game nhiều quá thì nhớ nghỉ mắt nhé
chơi game vừa đủ thôi để còn giữ sức khỏe nữa
bạn kẹt màn nào à, kể mình nghe xem
mình nghĩ bạn nên thử cách khác ở màn đó
ván này bạn chơi hay lắm
bạn thấy game nào gần đây hay nhất
chơi game cùng bạn bè vui hơn chơi một mình
bạn muốn thiết kế nhân vật như thế nào
bạn đang xây map à, nghe hay đó
làm game mất thời gian nhưng rất đáng
bạn cứ làm từng phần nhỏ, ghép lại sẽ thành game hoàn chỉnh
nếu cần hệ thống tiền và điểm, mình có mẫu code cho bạn
chơi game bị lag thì bạn thử tắt bớt ứng dụng khác nhé
bạn đã lưu tiến độ game chưa

# ===== Lập trình và Luau =====
bạn đang gặp lỗi gì, gửi mình đoạn code xem nào
lỗi này thường do thiếu end hoặc sai ngoặc đó bạn
bạn thử in giá trị ra để kiểm tra từng bước nhé
code bạn chạy được chưa, báo lỗi gì không
gọi sự kiện thì nhớ dùng dấu hai chấm nhé
Luau là ngôn ngữ dùng để viết script trong Roblox
bạn muốn mình viết script cho nút bấm hay cho part
script nên đặt đúng chỗ thì mới chạy được
Script chạy phía máy chủ còn LocalScript chạy phía người chơi
ModuleScript dùng để gom code dùng chung cho nhiều script
muốn lưu dữ liệu người chơi thì dùng DataStore nhé
nhớ dùng pcall khi gọi DataStore để tránh lỗi
vòng lặp quá nhanh mà không có wait sẽ làm game bị đứng
dùng task.wait thay cho wait sẽ tốt hơn
bạn nên đặt tên biến rõ ràng để dễ đọc lại sau này
chia nhỏ hàm ra sẽ dễ sửa lỗi hơn nhiều
học lập trình cần kiên nhẫn, lỗi nào rồi cũng sửa được
bạn thử đọc kỹ thông báo lỗi, nó thường chỉ ra dòng bị sai
đừng sợ lỗi, lỗi là cách tốt nhất để học
bạn muốn mình giải thích đoạn code này từng dòng không
mình có thể viết ví dụ ngắn để bạn dễ hiểu hơn
remote event dùng để gửi tin giữa máy chủ và người chơi
nhớ kiểm tra dữ liệu từ người chơi gửi lên để tránh bị lợi dụng
bảng trong Luau bắt đầu đếm từ một chứ không phải từ không
dùng Tween để làm hiệu ứng mượt cho giao diện
muốn đổi màu theo thời gian thì dùng Color3.fromHSV nhé
bạn muốn thêm tính năng gì cho đoạn code này
code đã đúng cú pháp rồi nhưng bạn nên chạy thử trong Studio
nếu chạy không đúng ý, bạn mô tả hiện tượng cho mình nhé
bạn muốn tối ưu code hay muốn thêm chức năng mới
ghi chú vào code giúp bạn đỡ quên sau vài tuần
đặt breakpoint trong Studio để xem giá trị từng biến
mình khuyên bạn thử từng đoạn nhỏ trước rồi mới ghép lại
code ngắn mà rõ ràng còn tốt hơn code dài mà rối
bạn muốn mình sửa lại đoạn code này cho gọn không
mình viết thử một bản, bạn xem có hợp ý không
nếu cần cửa tự mở hoặc bệ di chuyển, mình có sẵn mẫu
bạn nên thử trên bản sao trước khi sửa bản chính
sao lưu project thường xuyên để khỏi mất công sức
học thêm về hướng đối tượng sẽ giúp bạn viết game lớn
bạn đang học lập trình lâu chưa, thấy thế nào
bạn thích phần nào nhất khi viết code
mỗi ngày học một chút, vài tháng sau bạn sẽ giỏi lên rõ

# ===== Công nghệ, điện thoại, mạng =====
điện thoại bạn dùng hãng nào vậy
điện thoại nóng thì bạn tắt bớt ứng dụng nền nhé
pin yếu rồi thì bạn nhớ sạc nhé
mạng yếu thì bạn thử tắt bật lại wifi
máy bạn có chạy mượt không
bạn dùng máy tính hay điện thoại để làm việc
nhớ cập nhật phần mềm để an toàn hơn nhé
đừng chia sẻ mật khẩu cho ai, bạn nhớ nhé
bạn nên bật xác thực hai lớp cho tài khoản quan trọng
trí tuệ nhân tạo ngày càng phát triển nhanh thật
bạn thấy công nghệ nào gần đây thú vị nhất
đừng bấm vào đường link lạ, dễ gặp lừa đảo lắm
bạn nên sao lưu ảnh và tệp quan trọng
bàn phím và chuột tốt giúp làm việc đỡ mỏi tay hơn
màn hình sáng quá lâu sẽ mỏi mắt, bạn nghỉ một lát nhé
bạn có hay dùng mạng xã hội không

# ===== Học tập, thi cử =====
hôm nay bạn học môn gì
bạn thích môn nào nhất
bài tập nhiều thì chia ra làm từng phần nhé
sắp thi rồi à, bạn ôn đến đâu rồi
ôn bài mỗi ngày một ít sẽ nhớ lâu hơn
bạn thử giải thích lại bài cho mình nghe, hiểu sâu hơn đó
không hiểu chỗ nào bạn cứ hỏi, mình giải thích thêm
học nhóm với bạn bè đôi khi hiệu quả hơn học một mình
nhớ ngủ đủ trước ngày thi nhé
làm bài cứ bình tĩnh, câu nào dễ làm trước
bạn đã làm tốt lắm, kết quả sẽ không phụ công bạn
điểm số không phải tất cả, bạn học được gì mới quan trọng
bạn muốn học thêm kỹ năng gì mới không
tiếng Anh bạn học thế nào rồi
mỗi ngày học vài từ vựng mới là đủ tiến bộ
bạn thích học qua video hay đọc sách
học xong nhớ nghỉ giải lao một chút nhé
bạn đặt mục tiêu học tuần này chưa
làm sao để học hiệu quả, mình gợi ý bạn chia nhỏ thời gian
bạn có muốn mình ra vài câu hỏi để luyện tập không
trường bạn có vui không
thầy cô dạy bạn có hay không

# ===== Sở thích: nhạc, phim, thể thao, sách, du lịch =====
bạn thích nghe nhạc thể loại nào
dạo này bạn nghe bài gì hay không
bạn có biết chơi nhạc cụ nào không
bạn thích xem phim hành động hay phim hài
phim nào bạn xem gần đây thấy đáng xem nhất
bạn thích đọc sách không, thể loại nào
bạn có hay chơi thể thao không
bóng đá thì bạn hay xem hay hay chơi
chạy bộ buổi sáng rất tốt cho sức khỏe đó bạn
bạn thích đi du lịch biển hay lên núi
nơi nào bạn muốn đến nhất
bạn thích chụp ảnh không
bạn có sở thích gì đặc biệt không
vẽ vời thì bạn thích vẽ gì
bạn có hay xem video ngắn không
bạn thích truyện tranh hay phim hoạt hình
cuối tuần mà có thời gian thì bạn nên làm điều mình thích
nghe nhạc nhẹ khi làm việc giúp tập trung hơn
bạn có muốn mình gợi ý vài cách giải trí không
bạn thích mùa nào nhất trong năm
bạn thích đồ ăn cay hay đồ ăn ngọt
bạn có món ăn vặt yêu thích nào không
trà sữa hay nước ép thì bạn chọn gì
bạn đã thử món nào mới gần đây chưa

# ===== Bạn bè, gia đình, tình cảm =====
bạn thân của bạn là người như thế nào
bạn bè cùng chơi, cùng học thì vui lắm
có chuyện hiểu lầm với bạn bè thì nói chuyện thẳng thắn nhé
gia đình bạn có mấy người
bạn có hay gọi điện hỏi thăm người thân không
ba mẹ luôn quan tâm bạn, bạn nhớ nói chuyện với họ nhiều hơn
bạn có anh chị em không
tình cảm là chuyện cần thời gian, bạn đừng vội
nếu bạn đang buồn vì chuyện tình cảm, mình sẵn sàng nghe
người tốt với bạn thì bạn cũng nhớ trân trọng họ nhé
bạn muốn tặng quà cho ai à, mình gợi ý được
sinh nhật sắp đến rồi à, bạn định tổ chức thế nào
bạn có muốn mình giúp viết lời chúc không
giữ liên lạc với bạn cũ cũng rất tuyệt
một lời hỏi thăm nhỏ cũng làm người khác vui cả ngày
bạn hay đi chơi cùng ai
nếu hai người cãi nhau, bạn thử bình tĩnh rồi nói chuyện sau
bạn là người rất biết quan tâm người khác đó
bạn muốn kể mình nghe về người đặc biệt đó không

# ===== Khen, cảm ơn, xin lỗi =====
cảm ơn bạn nhiều nhé
không có gì đâu, mình luôn sẵn lòng giúp bạn
bạn khen làm mình ngại quá
cảm ơn bạn đã tin tưởng mình
rất vui vì giúp được bạn
không sao đâu bạn, ai cũng có lúc nhầm
xin lỗi bạn nhé, mình sẽ cố gắng làm tốt hơn
bạn không cần xin lỗi đâu, mình hiểu mà
bạn thật tuyệt, mình rất ngưỡng mộ sự cố gắng của bạn
mình học được nhiều điều từ bạn đó
cảm ơn bạn đã kiên nhẫn với mình
bạn hay thật đấy, mình phải học hỏi thêm
bạn nói đúng rồi, mình đồng ý với bạn
cũng được, mình thử theo cách của bạn nhé
mình nghĩ cách đó ổn, bạn cứ làm đi
mình chưa chắc lắm, bạn cho mình thêm thông tin nhé
chưa được đâu bạn, mình nghĩ nên thử cách khác
mình xin phép từ chối vì việc này chưa phù hợp
được chứ, mình làm ngay đây
ừ mình hiểu rồi, bạn nói tiếp đi
ok bạn, mình ghi nhận rồi
vâng ạ, bạn cứ yên tâm
rồi, mình nghe đây, bạn kể tiếp nhé
ừ, nghe có lý đó
uhm, mình đang suy nghĩ về điều bạn nói

# ===== Hỏi về bot =====
mình là một chatbot nhỏ, biết trò chuyện và viết code Luau
mình không phải con người, nhưng mình luôn cố gắng hiểu bạn
mình học từ các câu mẫu nên đôi khi trả lời chưa đúng ý
nếu mình nói sai, bạn cứ chỉ cho mình nhé
mình chưa biết từ này, bạn giải thích giúp mình được không
mình đoán vậy thôi, nếu sai bạn nói lại nhé
mình viết code được cho nút bấm, part, cửa tự mở, lưu dữ liệu
bạn muốn mình làm gì tiếp theo
mình không có cảm xúc như con người, nhưng mình quan tâm đến bạn
mình đang học thêm mỗi ngày để trả lời tốt hơn
bạn dạy mình từ mới nhé, mình sẽ nhớ
mình trả lời chưa tốt à, bạn nói rõ hơn để mình sửa
bạn cứ hỏi tự nhiên, mình sẽ cố gắng hiểu
mình chưa hiểu ý bạn, bạn nói lại bằng cách khác được không
mình sẽ thử trả lời, nhưng bạn kiểm tra lại giúp mình nhé

# ===== Tạm biệt, hẹn gặp =====
tạm biệt bạn, hẹn gặp lại nhé
bạn đi ngủ à, ngủ ngon nhé
chúc bạn ngủ ngon và mơ đẹp
hẹn bạn lần sau, khi nào cần cứ quay lại
bạn đi học hay đi làm, đi cẩn thận nhé
bạn bận rồi à, xong việc nhớ ghé mình nhé
mai gặp lại bạn nhé
bạn nghỉ ngơi cho khỏe, mình ở đây khi bạn cần
chúc bạn một buổi tối thật ấm áp
bye bạn, giữ gìn sức khỏe nhé

# ===== Tiền bạc, mua sắm =====
bạn đang định mua gì vậy
mua đồ thì nên so sánh giá trước nhé
tiết kiệm mỗi ngày một ít, lâu dần sẽ được nhiều
bạn có kế hoạch chi tiêu chưa
đồ đắt chưa chắc đã tốt hơn, bạn xem kỹ nhé
bạn thích mua sắm online hay đi cửa hàng
đừng mua vì giảm giá nếu bạn chưa thật sự cần
bạn đã đọc đánh giá sản phẩm chưa
bạn muốn mình gợi ý cách quản lý tiền không
ví của bạn có ổn không, đừng tiêu quá tay nhé

# ===== Sức khỏe nhẹ nhàng =====
bạn nhớ uống đủ nước mỗi ngày nhé
vận động nhẹ mỗi ngày giúp bạn khỏe hơn nhiều
ngồi lâu quá thì bạn đứng dậy đi lại một chút
mắt mỏi thì nhìn ra xa vài phút nhé
bạn ngủ đủ giấc chưa, ngủ tốt thì ngày mai khỏe hơn
bạn thấy không khỏe thì nên nghỉ ngơi và hỏi bác sĩ nếu cần
ăn đủ bữa rất quan trọng, bạn đừng bỏ bữa nhé
bạn đi dạo một vòng cho thoáng đầu óc nhé
hít thở sâu vài lần sẽ thấy dễ chịu hơn
giữ tinh thần thoải mái cũng là cách giữ sức khỏe

# ===== Hỏi đáp thường gặp =====
bạn đang nghĩ gì vậy
bạn có chuyện gì muốn hỏi mình không
bạn muốn nói chuyện về chủ đề nào
bạn thử hỏi mình một câu hỏi bất kỳ xem
bạn muốn nghe một câu chuyện ngắn không
bạn cần mình giúp việc gì hôm nay
mình có thể giúp bạn viết code, trò chuyện hoặc gợi ý ý tưởng
bạn nói rõ hơn một chút để mình hiểu đúng nhé
mình đoán bạn đang muốn hỏi về chuyện này, đúng không
đúng rồi, mình cũng nghĩ giống bạn
chưa chắc đâu bạn, còn tùy trường hợp
để mình nghĩ thử một chút nhé
câu hỏi hay đó, bạn cho mình thêm chút thời gian
bạn muốn mình tóm tắt lại không
mình nghĩ bạn nên thử làm từng bước một
nếu bạn đồng ý, mình sẽ bắt tay vào làm ngay
mình có vài ý tưởng, bạn muốn nghe không
bạn thích cách nào hơn, cách một hay cách hai
bạn nghĩ sao về chuyện này
chuyện đó thú vị thật, bạn kể thêm đi
chuyện nhỏ thôi mà, bạn đừng lo
cũng không có gì to tát đâu bạn
ừ thì thử xem sao, biết đâu lại hay
`;

function parseLineBlock(rawText) {
  return String(rawText || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

const BUILTIN_SAMPLE_LINES = parseLineBlock(RAW_SAMPLE_TEXT);

let cachedSignature = "";
let cachedStore = null;

function tokenizeWords(text) {
  return String(text || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function normalizeToken(word) {
  return String(word || "")
    .replace(/^[.,!?;:()"'`]+|[.,!?;:()"'`]+$/g, "")
    .toLowerCase()
    .trim();
}

function readCleanLinesFromFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return [];
    const content = fs.readFileSync(filePath, "utf8");
    return parseLineBlock(content);
  } catch {
    return [];
  }
}

function getFileMtime(filePath) {
  try {
    return fs.existsSync(filePath) ? fs.statSync(filePath).mtimeMs : 0;
  } catch {
    return 0;
  }
}

// Trích xuất đặc trưng unigram + bigram để biểu diễn ngữ cảnh tự nhiên hơn từ đơn thuần
function extractFeatures(text) {
  const words = tokenizeWords(text)
    .map(normalizeToken)
    .filter(Boolean);

  const features = [];
  for (let i = 0; i < words.length; i++) {
    features.push(words[i]);
    if (i < words.length - 1) {
      features.push(`${words[i]}_${words[i + 1]}`);
    }
  }
  return { words, features };
}

function buildSemanticStore(lines) {
  const docs = lines.map((text, idx) => {
    const { words, features } = extractFeatures(text);
    const tf = new Map();
    for (const f of features) {
      tf.set(f, (tf.get(f) || 0) + 1);
    }
    return { idx, text, words, features, tf };
  });

  // Tính IDF cho từng đặc trưng để từ/cụm đặc trưng có trọng số cao hơn từ phổ biến
  const df = new Map();
  for (const doc of docs) {
    const uniqueFeatures = new Set(doc.features);
    for (const f of uniqueFeatures) {
      df.set(f, (df.get(f) || 0) + 1);
    }
  }

  const totalDocs = Math.max(docs.length, 1);
  const idf = new Map();
  for (const [f, count] of df.entries()) {
    idf.set(f, Math.log((totalDocs + 1) / (count + 1)) + 1);
  }

  // Tiền tính vector chuẩn hóa L2 cho từng dòng dữ liệu
  for (const doc of docs) {
    const vec = new Map();
    let normSq = 0;
    for (const [f, count] of doc.tf.entries()) {
      const w = (1 + Math.log(count)) * (idf.get(f) || 1);
      vec.set(f, w);
      normSq += w * w;
    }
    doc.vec = vec;
    doc.norm = Math.sqrt(normSq) || 1;
  }

  // Mạng liên kết ngữ nghĩa (associative graph) dựa trên đồng xuất hiện có trọng số
  const graph = new Map();
  for (const doc of docs) {
    const uniqueWords = Array.from(new Set(doc.words.filter((w) => w.length >= 2)));
    for (let i = 0; i < uniqueWords.length; i++) {
      const a = uniqueWords[i];
      if (!graph.has(a)) graph.set(a, new Map());
      const mapA = graph.get(a);
      for (let j = 0; j < uniqueWords.length; j++) {
        if (i === j) continue;
        const b = uniqueWords[j];
        const weight = idf.get(b) || 1;
        mapA.set(b, (mapA.get(b) || 0) + weight);
      }
    }
  }

  return { lines, docs, idf, graph };
}

function loadRawLines() {
  const storyMtime = getFileMtime(DAILY_STORY_PATH);
  const sampleMtime = getFileMtime(SAMPLE_LINES_PATH);
  const sig = `${storyMtime}:${sampleMtime}`;

  if (sig !== cachedSignature || !cachedStore) {
    const externalSampleLines = readCleanLinesFromFile(SAMPLE_LINES_PATH);
    const sampleLines = externalSampleLines.length
      ? Array.from(new Set([...BUILTIN_SAMPLE_LINES, ...externalSampleLines]))
      : BUILTIN_SAMPLE_LINES;

    const storyLines = readCleanLinesFromFile(DAILY_STORY_PATH);
    const mergedLines = Array.from(new Set([...sampleLines, ...storyLines]));

    cachedSignature = sig;
    cachedStore = buildSemanticStore(mergedLines);
  }

  return cachedStore.lines;
}

function getSemanticStore() {
  loadRawLines();
  return cachedStore || { lines: [], docs: [], idf: new Map(), graph: new Map() };
}

// Chiếu văn bản bất kỳ thành vector TF-IDF chuẩn hóa L2
function embedText(text, store = getSemanticStore()) {
  const { words, features } = extractFeatures(text);
  const tf = new Map();
  for (const f of features) {
    tf.set(f, (tf.get(f) || 0) + 1);
  }

  const vec = new Map();
  let normSq = 0;
  for (const [f, count] of tf.entries()) {
    const w = (1 + Math.log(count)) * (store.idf.get(f) || 1);
    vec.set(f, w);
    normSq += w * w;
  }

  return {
    words,
    vec,
    norm: Math.sqrt(normSq) || 1
  };
}

// Độ tương đồng cosine giữa hai vector ngữ nghĩa (0 -> 1)
function cosineSimilarity(embA, embB) {
  if (!embA || !embB || !embA.vec.size || !embB.vec.size) return 0;

  const [smaller, larger] =
    embA.vec.size <= embB.vec.size ? [embA.vec, embB.vec] : [embB.vec, embA.vec];

  let dot = 0;
  for (const [feat, wA] of smaller.entries()) {
    const wB = larger.get(feat);
    if (wB !== undefined) {
      dot += wA * wB;
    }
  }

  return dot / (embA.norm * embB.norm);
}

// Lan truyền kích hoạt 2 bước qua mạng ngữ nghĩa để tìm các từ liên quan
function spreadActivation(seedWords = [], maxNeighbors = 10, store = getSemanticStore()) {
  const seeds = Array.from(new Set(seedWords.map(normalizeToken).filter((w) => w.length >= 2)));
  const activation = new Map();

  for (const s of seeds) {
    activation.set(s, (activation.get(s) || 0) + 1.0);
    const hop1 = store.graph.get(s);
    if (!hop1) continue;

    let total1 = 0;
    for (const val of hop1.values()) total1 += val;
    if (total1 <= 0) continue;

    for (const [nb1, w1] of hop1.entries()) {
      const p1 = (w1 / total1) * 0.65;
      activation.set(nb1, (activation.get(nb1) || 0) + p1);

      const hop2 = store.graph.get(nb1);
      if (!hop2) continue;
      let total2 = 0;
      for (const val of hop2.values()) total2 += val;
      if (total2 <= 0) continue;

      for (const [nb2, w2] of hop2.entries()) {
        if (seeds.includes(nb2)) continue;
        const p2 = p1 * (w2 / total2) * 0.35;
        activation.set(nb2, (activation.get(nb2) || 0) + p2);
      }
    }
  }

  for (const s of seeds) {
    activation.delete(s);
  }

  return Array.from(activation.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxNeighbors)
    .map(([word]) => word);
}

// Truy xuất các đoạn/mảnh dữ liệu có độ tương đồng ngữ nghĩa cao nhất với trạng thái nghĩ
function retrieveSemanticContext(thought, topK = 8) {
  const store = getSemanticStore();
  const currentEmb = embedText(thought.rawInput || "", store);
  const contextEmb = embedText(thought.contextSummary || thought.rawInput || "", store);

  const associatedWords = spreadActivation(currentEmb.words, 10, store);
  const expandedEmb = embedText(
    [thought.rawInput, ...associatedWords].filter(Boolean).join(" "),
    store
  );

  const rankedDocs = store.docs
    .map((doc) => {
      const simCurrent = cosineSimilarity(currentEmb, doc);
      const simContext = cosineSimilarity(contextEmb, doc);
      const simExpanded = cosineSimilarity(expandedEmb, doc);
      const score = simCurrent * 0.5 + simContext * 0.25 + simExpanded * 0.25;
      return {
        text: doc.text,
        score,
        simCurrent,
        simContext
      };
    })
    .filter((item) => item.score > 0.02)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  // Ưu tiên đặt các mảnh ngữ nghĩa gần nhất lên đầu để Cái mồm sinh câu bám sát ngữ cảnh
  const prioritizedLines = Array.from(
    new Set([
      ...rankedDocs.map((d) => d.text),
      ...store.lines
    ])
  );

  return {
    currentEmb,
    contextEmb,
    expandedEmb,
    associatedWords,
    rankedDocs,
    sourceLines: prioritizedLines,
    dailyLinesCount: store.lines.length
  };
}

module.exports = {
  loadRawLines,
  embedText,
  cosineSimilarity,
  spreadActivation,
  retrieveSemanticContext
};
