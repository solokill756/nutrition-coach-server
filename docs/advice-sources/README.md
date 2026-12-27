# Tài liệu "cách làm" cho RAG

Sáu bản tóm tắt ngắn bằng tiếng Anh về **cách** ăn bớt muối, bớt chất béo bão hoà, ăn thêm rau và uống nước. AI dùng chúng để gợi ý việc làm cụ thể. Đây không phải nguồn của ngưỡng hay con số, và không phải lời khuyên y tế.

Mỗi file tự diễn đạt lại từ một trang của cơ quan chính phủ Nhật (`Source:`), đọc ngày ghi ở `Accessed:`.

## Đọc trước khi nạp

Chủ app hoặc người có chuyên môn (bác sĩ, chuyên gia dinh dưỡng) phải đọc từng file và đối chiếu với trang nguồn trước khi nạp.

## Cách nạp

Trang quản trị tài liệu RAG chỉ nhận file **PDF** (tối đa 50 MB) hoặc đường link tới trang HTML/PDF. File `.md` không tải lên trực tiếp được.

1. Xuất từng file `.md` ra PDF có chữ chọn được (không phải ảnh chụp). Tiêu đề tài liệu lấy từ tiêu đề trong PDF hoặc tên file, nên đặt tên file dễ hiểu; đổi được trên trang quản trị.
2. Đăng nhập trang quản trị, mở phần tài liệu RAG, tải từng PDF lên (`POST /admin/rag/documents/upload`).
3. Đợi tài liệu chuyển sang `ready`. Nếu `failed`, xem lỗi của job.
4. Mở các đoạn (chunk) của tài liệu: kiểm tra nội dung, nhãn, và đoạn bị đánh dấu cần xem lại.

**Đừng dán link ở dòng `Source:` vào ô thêm bằng link.** Làm vậy sẽ nạp cả trang gốc tiếng Nhật, có con số mục tiêu và nội dung về bệnh, chứ không phải bản tóm tắt này.

Khi sửa một file đã nạp, xoá tài liệu cũ rồi tải bản mới.
