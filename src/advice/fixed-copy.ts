import type { AdviceLanguage, AdviceTopic } from "./types";

type Copy = Record<AdviceLanguage, string>;

/**
 * The app fills in {avg} and {limit} with whole phrases from phraseFact, and {food} with a logged food. In the
 * Japanese weight sentence {avg} is its end, from phraseWeightJa.
 * `observationWithFood` is missing where naming a food makes no sense.
 */
type TopicCopy = { title: Copy; observation: Copy; observationWithFood?: Copy; actions: Record<string, Copy> };

const OVER_LIMIT: Pick<TopicCopy, "observation" | "observationWithFood"> = {
  observation: {
    vi: "Bạn đang ăn {avg}, {limit}.",
    ja: "{avg}をとっています。{limit}です。",
    en: "You eat {avg}, while {limit}.",
  },
  observationWithFood: {
    vi: "Bạn đang ăn {avg}, {limit}. Món góp nhiều nhất là {food}.",
    ja: "{avg}をとっています。{limit}です。最も多くとっているのは「{food}」からです。",
    en: "You eat {avg}, while {limit}. The largest amount comes from {food}.",
  },
};

// No digits (kanji ones included, この1週間 aside), allergens or judgement in any sentence; the spec checks what it can.
// Titles say "limit" and not "advised level", because the limit may be the person's own.
export const FIXED_COPY: Record<AdviceTopic, TopicCopy> = {
  salt: {
    title: {
      vi: "Muối đang cao hơn mức đề ra",
      ja: "食塩が目安を上回っています",
      en: "Salt is above the daily limit",
    },
    ...OVER_LIMIT,
    actions: {
      salt_broth: {
        vi: "Khi ăn món nước, để lại phần nước dùng.",
        ja: "汁のある料理は、汁を飲み干さずに残しましょう。",
        en: "When you eat a soupy dish, leave the liquid in the bowl.",
      },
      salt_dip: {
        vi: "Chấm nhẹ thay vì rưới nước sốt lên món ăn.",
        ja: "調味料は料理に直接かけず、小皿にとって軽くつけて食べましょう。",
        en: "Dip your food lightly instead of pouring condiments over it.",
      },
      salt_label: {
        vi: "Khi mua đồ đóng gói, so dòng 食塩相当量 (muối) tính trên cùng một lượng và chọn gói có số thấp hơn.",
        ja: "包装された食品を買うときは、食塩相当量を同じ量あたりで見比べて、数値の低いほうを選びましょう。",
        en: "When you buy packaged food, compare the 食塩相当量 (salt) line for the same amount and pick the pack with the lower number.",
      },
    },
  },
  saturated_fat: {
    title: {
      vi: "Chất béo bão hoà cao hơn mức đề ra",
      ja: "飽和脂肪酸が目安を上回っています",
      en: "Saturated fat is above the daily limit",
    },
    ...OVER_LIMIT,
    actions: {
      fat_cooking: {
        vi: "Chọn món luộc, hấp hoặc nướng ở bữa tới.",
        ja: "次の食事では、ゆでる・蒸す・焼く料理を選びましょう。",
        en: "Choose boiled, steamed or grilled dishes for your next meal.",
      },
      fat_trim: {
        vi: "Bỏ bớt phần mỡ và da khi ăn thịt.",
        ja: "肉を食べるときは、脂身や皮をなるべく取り除きましょう。",
        en: "When you eat meat, trim off some of the fat and skin.",
      },
      fat_label: {
        vi: "Nếu nhãn có dòng 飽和脂肪酸 (chất béo bão hoà), so các gói tính trên cùng một lượng và chọn gói có số thấp hơn.",
        ja: "包装された食品を買うとき、飽和脂肪酸の表示があれば、同じ量あたりで見比べて、数値の低いほうを選びましょう。",
        en: "If the label has a 飽和脂肪酸 (saturated fat) line, compare it for the same amount and pick the pack with the lower number.",
      },
    },
  },
  energy: {
    title: {
      vi: "Năng lượng đang cao hơn mục tiêu",
      ja: "エネルギーが目標を上回っています",
      en: "Energy is above your target",
    },
    observation: {
      vi: "Bạn đang ăn {avg}, {limit}.",
      ja: "{avg}をとっています。{limit}です。",
      en: "You eat {avg}, compared with {limit}.",
    },
    observationWithFood: {
      vi: "Bạn đang ăn {avg}, {limit}. Món góp nhiều nhất là {food}.",
      ja: "{avg}をとっています。{limit}です。最も多くとっているのは「{food}」からです。",
      en: "You eat {avg}, compared with {limit}. The largest amount comes from {food}.",
    },
    actions: {
      energy_drink: {
        vi: "Đổi đồ uống có đường hôm nay sang nước lọc hoặc trà không đường.",
        ja: "今日の甘い飲み物を、水や無糖のお茶に替えてみましょう。",
        en: "Swap today's sugary drinks for water or unsweetened tea.",
      },
      energy_vegetables: {
        vi: "Thêm một phần rau vào bữa tới và ăn rau trước.",
        ja: "次の食事に野菜のおかずを加えて、野菜から先に食べましょう。",
        en: "Add a portion of vegetables to your next meal and eat it first.",
      },
      energy_slow: {
        vi: "Ăn chậm lại và dừng khi vừa no.",
        ja: "ゆっくり食べて、ちょうどよい満腹感で食べ終えましょう。",
        en: "Eat more slowly and stop when you are comfortably full.",
      },
    },
  },
  weight: {
    title: {
      vi: "Cân nặng gần đây của bạn",
      ja: "最近の体重",
      en: "Your recent weight",
    },
    observation: {
      vi: "Cân nặng của bạn {avg}.",
      ja: "体重は{avg}。",
      en: "Your weight is {avg}.",
    },
    actions: {
      weight_same_time: {
        vi: "Cân vào cùng một giờ trong ngày để dễ so sánh.",
        ja: "変化を比べやすいように、体重はいつも同じ時間帯にはかりましょう。",
        en: "Weigh yourself at the same time of day so it is easier to compare.",
      },
      weight_weekly: {
        vi: "Ghi cân nặng tuần này khi tiện.",
        ja: "都合のよいときに、今週の体重を記録しましょう。",
        en: "Log your weight this week when it suits you.",
      },
      weight_walk: {
        vi: "Đi bộ một quãng ngắn sau bữa tới nếu bạn thấy khoẻ.",
        ja: "体調がよければ、次の食事のあとに少し歩いてみましょう。",
        en: "Take a short walk after your next meal if you feel up to it.",
      },
    },
  },
  water: {
    title: {
      vi: "Lượng nước bạn đã ghi",
      ja: "水分の記録",
      en: "The water you logged",
    },
    observation: {
      vi: "Mấy ngày qua, bạn {avg}.",
      ja: "ここ数日、{avg}しています。",
      en: "Over the past few days, your diary shows {avg}.",
    },
    actions: {
      water_meal: {
        vi: "Uống một cốc nước cùng bữa tới.",
        ja: "次の食事では、食事といっしょにコップの水を飲みましょう。",
        en: "Drink a glass of water with your next meal.",
      },
      water_bottle: {
        vi: "Để một chai nước ở chỗ dễ thấy.",
        ja: "水のボトルを、目につくところに置いておきましょう。",
        en: "Keep a bottle of water where you can easily see it.",
      },
      water_tea: {
        vi: "Chọn trà không đường khi mua đồ uống.",
        ja: "飲み物を買うときは、無糖のお茶を選びましょう。",
        en: "Choose unsweetened tea when you buy a drink.",
      },
    },
  },
  habit: {
    title: {
      vi: "Thói quen ăn uống của bạn",
      ja: "最近の食習慣",
      en: "Your eating habits",
    },
    observation: {
      vi: "Tuần qua bạn có ghi nhật ký ăn uống.",
      ja: "この1週間に食事の記録があります。",
      en: "You have logged meals this past week.",
    },
    observationWithFood: {
      // "Log" and not "eat": the food may be a drink.
      vi: "Dạo này bạn hay ghi {food}.",
      ja: "最近よく記録しているのは「{food}」です。",
      en: "You have often had {food} lately.",
    },
    actions: {
      habit_vegetables: {
        vi: "Thêm một phần rau vào bữa tới.",
        ja: "次の食事に、野菜のおかずを足してみましょう。",
        en: "Add a portion of vegetables to your next meal.",
      },
      habit_log: {
        vi: "Ghi món ngay sau khi ăn để số liệu sát hơn.",
        ja: "数値がより正確になるように、食べたらすぐに記録しましょう。",
        en: "Log your food right after eating so the figures are more accurate.",
      },
      // Reads "scan" again once the app can scan labels.
      habit_scan: {
        vi: "Đọc nhãn món đóng gói tiếp theo để biết lượng muối.",
        ja: "次に包装食品を食べるときは、栄養成分表示で食塩相当量を確かめましょう。",
        en: "Read the label of your next packaged food to see how much salt it has.",
      },
      habit_regular: {
        vi: "Ăn các bữa hôm nay vào giờ quen thuộc của bạn.",
        ja: "今日の食事は、いつもの時間にとりましょう。",
        en: "Eat today's meals at your usual times.",
      },
      habit_side: {
        vi: "Khi chọn món, ưu tiên suất có rau đi kèm.",
        ja: "料理を選ぶときは、野菜が付いているものを優先しましょう。",
        en: "When you choose a dish, pick one that comes with vegetables.",
      },
      habit_focus: {
        vi: "Ăn một bữa hôm nay mà không nhìn điện thoại.",
        ja: "今日は、スマートフォンを見ない食事の時間をつくってみましょう。",
        en: "Have a meal today without looking at your phone.",
      },
      habit_tomorrow: {
        vi: "Chuẩn bị sẵn một món quen cho bữa sáng mai.",
        ja: "明日の朝食に、食べ慣れたものを用意しておきましょう。",
        en: "Get something familiar ready for tomorrow's breakfast.",
      },
    },
  },
};
