# Benchmark rerank cho issue #37

PR #45 đã giới hạn rerank ở 5 giây theo mặc định, rút shortlist từ 10 xuống 6 đoạn và giảm nội dung mỗi đoạn từ 900 xuống 500 ký tự. Dashboard AI bỏ lượt gọi rerank và dùng chung ngân sách 20 giây cho tìm kiếm lẫn sinh gợi ý. [Issue #37](https://github.com/solokill756/nutrition-coach-server/issues/37) · [PR #45](https://github.com/solokill756/nutrition-coach-server/pull/45)

## Độ trễ trước và sau

Đo ngày 2026-11-21 trên hai bản build `e471648` (trước PR #45) và `b57f254` (nhánh hiện tại, đã chứa PR #45). Cả hai dùng cùng một snapshot chỉ đọc của 213 đoạn đang hoạt động từ 11 tài liệu nguồn công khai, cùng `gemini-3.1-flash-lite`, `TOP_K=6` và bật mở rộng truy vấn. Ollama từ chối kết nối từ máy chạy benchmark và container API, nên phép đo dùng BM25 mà không có điểm vector.

Mỗi phiên bản chạy một lần cho mỗi hồ sơ giả lập. Phép đo gọi trực tiếp `RecipeBuilderService.generateRecipe` và `DashboardAiService.buildAiSuggestion`, dùng hồ sơ và danh mục nguyên liệu giả lập. Thời gian tổng tính từ lúc gọi service đến khi nhận kết quả, không gồm HTTP hay tải dữ liệu tài khoản. Tìm kiếm bao gồm mở rộng truy vấn và rerank. Gemini có trả HTTP 429 và retry trong đợt đo, nên chênh lệch tổng phản ánh cả độ dao động của dịch vụ.

| Luồng | Hồ sơ | Mở rộng, giây | Rerank, giây | Tìm kiếm, giây | Sinh, giây | Tổng, giây |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Recipe Builder | Tăng huyết áp | 2,45 → 2,29 | 2,41 → 1,84 | 4,89 → 4,16 | 2,53 → 2,42 | 7,42 → 6,58 |
| Recipe Builder | Đái tháo đường típ 2 | 1,11 → 7,15 | 15,23 → 1,57 | 16,36 → 8,75 | 9,34 → 3,31 | 25,71 → 12,06 |
| Recipe Builder | Dị ứng trứng | 2,40 → 3,36 | 3,21 → 3,25 | 5,61 → 6,63 | 2,29 → 2,06 | 7,90 → 8,69 |
| Dashboard AI | Tăng huyết áp | 3,58 → 2,94 | 2,52 → bỏ qua | 6,13 → 2,96 | 5,22 → 1,30 | 11,34 → 4,26 |
| Dashboard AI | Đái tháo đường típ 2 | 3,58 → 2,14 | 8,89 → bỏ qua | 12,52 → 2,19 | 5,06 → 4,37 | 17,57 → 6,56 |
| Dashboard AI | Dị ứng trứng | 1,43 → 2,69 | 5,10 → bỏ qua | 6,56 → 2,72 | 2,21 → 3,34 | 8,77 → 6,06 |

Recipe Builder giảm độ dài trung bình phần prompt rerank từ 11.912 xuống 5.125 ký tự (57%). Trung vị thời gian rerank giảm từ 3,21 xuống 1,84 giây. Dashboard AI bỏ một lượt gọi Gemini ở cả ba hồ sơ và tổng thời gian trung vị giảm từ 11,34 xuống 6,06 giây. Cả 12 lượt đều sinh kết quả.

## Độ liên quan của đoạn tham chiếu

So sánh Recipe Builder bật và tắt LLM rerank trên `b57f254`. Dùng cùng truy vấn gốc, snapshot và cấu hình BM25, đồng thời tắt mở rộng truy vấn ở cả hai chế độ. Chấm thủ công những đoạn thực sự được đưa vào prompt. Một đoạn được tính là liên quan nếu cung cấp thông tin áp dụng trực tiếp cho vấn đề chính của hồ sơ, như giảm natri khi chọn hoặc chế biến món, chọn khẩu phần hoặc carbohydrate cho bữa ăn, hoặc nhận diện nhãn và nguy cơ lẫn trứng. Điểm dưới đây là số đoạn liên quan chia cho số đoạn được đưa vào prompt.

| Hồ sơ | Bật rerank | Tắt rerank | Nội dung quyết định điểm |
| --- | ---: | ---: | --- |
| Tăng huyết áp | 1/2 | 1/1 | Cả hai chế độ đưa được hướng dẫn chọn thực phẩm ít natri. |
| Đái tháo đường típ 2 | 0/3 | 0/2 | Các đoạn về vận động, dinh dưỡng chung và chương trình của WHO thiếu hướng dẫn chọn món hoặc khẩu phần cho hồ sơ. |
| Dị ứng trứng | 0/3 | 1/3 | Khi tắt rerank, một đoạn FDA có thông tin về ghi nhãn trứng và kiểm soát lẫn dị nguyên. |
| **Tổng** | **1/8** | **2/6** | |

Ở lượt đầu của hồ sơ tăng huyết áp, Gemini trả 429 và rerank hết hạn ở 5.002 ms. Kết quả khớp với chế độ tắt rerank. Bảng dùng lượt chạy lại có đủ sáu điểm từ Gemini để so sánh tác động của việc xếp hạng. Trong ba lượt bật rerank có đủ điểm, bước rerank mất 1,81–2,36 giây.

## Quyết định đề xuất

Tiếp tục bỏ LLM rerank cho Dashboard AI. Với Recipe Builder, mẫu BM25 này chưa cho thấy độ liên quan tăng khi bật rerank. Giữ khả năng bật hoặc tắt bằng cấu hình và đo lại với embedding `bge-m3` cùng bộ truy vấn được gắn nhãn trước khi đổi mặc định cho hybrid.

`npm run build` thành công. `npm test -- --runInBand` qua 86 suite với 765 test, gồm kiểm tra Dashboard trả gợi ý dự phòng ở giây thứ 20 khi tổng thời gian tìm kiếm và sinh vượt ngân sách.
