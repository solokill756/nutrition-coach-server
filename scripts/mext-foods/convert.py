"""Makes src/meal-planning/mext-foods/data.json from the workbooks of MEXT and names.tsv.

Source: 日本食品標準成分表（八訂）増補2023年, https://www.mext.go.jp/a_menu/syokuhinseibun/mext_00001.html
  main table        20260327-mxt_kagsei-mext-000029402_02.xlsx, sheet 表全体
  fatty acids       20260327-mxt_kagsei-mext-000029402_09.xlsx, table 1 (per 100 g edible part), sheet 表全体
  carbohydrates     20260327-mxt_kagsei-mext-000029402_13.xlsx, main table (per 100 g edible part), sheet 表全体
Usage: python3 -I scripts/mext-foods/convert.py <main.xlsx> <fatty-acids.xlsx> <carbohydrates.xlsx>
Only the standard library is used. The workbooks are not kept in the repository.

names.tsv is written by hand: code, Vietnamese name, Japanese everyday name, other names to search by ("; " between).
The Vietnamese names are our own translation. The order of its lines is the order of the foods: everyday foods first.
"""
import json
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

MAIN = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL_ID = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"

# Column letter in the main table, and the tagname or symbol its header row must show.
NUTRIENTS = {
    "calories": ("G", "ENERC_KCAL"), "protein": ("J", "PROT-"), "fat": ("M", "FAT-"), "carbs": ("U", "CHOCDF-"),
    "fiber": ("S", "FIB-"), "sodium": ("X", "NA"), "cholesterol": ("L", "CHOLE"), "potassium": ("Y", "K"),
    "calcium": ("Z", "CA"), "magnesium": ("AA", "MG"), "phosphorus": ("AB", "P"), "iron": ("AC", "FE"),
    "zinc": ("AD", "ZN"), "vitaminA": ("AQ", "VITA_RAE"), "vitaminD": ("AR", "VITD"), "vitaminE": ("AS", "TOCPHA"),
    "vitaminK": ("AW", "VITK"), "vitaminB6": ("BB", "VITB6A"), "vitaminB12": ("BC", "VITB12"),
    "folateDfe": ("BD", "FOL"), "vitaminC": ("BG", "VITC"), "salt": ("BI", "NACL_EQ"),
}
SATURATED_FAT = ("I", "FASAT")
# Grilled bacon: the workbook gives 25 mg of palmitic acid where boiled bacon has 3400, so its total is far too low.
UNSURE_SATURATED_FAT = {"11315"}
SUGARS = {
    "glucose": ("H", "GLUS"), "fructose": ("I", "FRUS"), "galactose": ("J", "GALS"), "sucrose": ("K", "SUCS"),
    "maltose": ("L", "MALS"), "lactose": ("M", "LACS"), "trehalose": ("N", "TRES"),
}
# Names of the notes column that would find the wrong food, or that are no names.
SKIPPED_NAMES = {
    ("06300", "おはぎ"): "means the sweet rice cake, this is a wild green",
    **{(code, "さけ"): "means salmon, this is its roe, kidney or flakes" for code in ("10140", "10141", "10142", "10447")},
    ("10207", "たら"): "means cod, this is its milt",
    **{(code, "まめ"): "means beans, this is kidney" for code in ("11093", "11167")},
    ("06260", "いんげんまめ"): "a regional word; elsewhere it is the dried bean 04007",
    **{(code, "なめたけ"): "means the seasoned mushrooms 08003" for code in ("08020", "08021", "08058")},
    ("04096", "うぐいす色きな粉あるいはうぐいすきな粉"): "two names in one; names.tsv has them",
    ("14004", "試料： 精製油"): "says what was measured",
    ("17134", "原材料がいかの場合はいしり"): "a sentence",
    ("17134", "いわし等の場合はいしる又はよしる"): "a sentence",
}
REQUIRED = ["calories", "protein", "fat", "carbs", "sodium"]


class Book:
    def __init__(self, path):
        self.zip = zipfile.ZipFile(path)
        self.strings = [
            # Only the text itself: the readings (rPh) of Japanese words are left out.
            "".join(t.text or "" for part in [si, *si.findall(MAIN + "r")] for t in part.findall(MAIN + "t"))
            for si in ET.fromstring(self.zip.read("xl/sharedStrings.xml"))
        ]
        targets = {r.get("Id"): r.get("Target") for r in ET.fromstring(self.zip.read("xl/_rels/workbook.xml.rels"))}
        sheets = ET.fromstring(self.zip.read("xl/workbook.xml")).find(MAIN + "sheets")
        self.sheets = {s.get("name"): "xl/" + targets[s.get(REL_ID)].lstrip("/").removeprefix("xl/") for s in sheets}

    def rows(self, sheet):
        """Each row as {column letters: text}."""
        for _, row in ET.iterparse(self.zip.open(self.sheets[sheet])):
            if row.tag != MAIN + "row":
                continue
            cells = {}
            for cell in row:
                value = cell.find(MAIN + "v")
                if value is not None and value.text is not None:
                    text = self.strings[int(value.text)] if cell.get("t") == "s" else value.text
                    cells[re.match("[A-Z]+", cell.get("r")).group()] = text
            yield cells
            row.clear()


def read_table(path, columns):
    """The food rows of the sheet 表全体, after checking that the header names the expected columns."""
    head, foods = [], {}
    for cells in Book(path).rows("表全体"):
        if re.fullmatch(r"\d{5}", cells.get("B", "")):
            foods[cells["B"]] = cells
        elif not foods:
            head.append(cells)
    for name, (letter, tag) in columns.items():
        if not any(cells.get(letter, "").strip() == tag for cells in head):
            sys.exit(f"{path}: column {letter} is not {tag} ({name}); the layout of the workbook changed")
    return foods


def number(text):
    """Tr is a trace, too small to report: 0. (x) is estimated from similar foods: x. '-' was not measured: None."""
    text = (text or "").strip().replace("†", "")
    text = text[1:-1].strip() if text.startswith("(") and text.endswith(")") else text
    if text in ("-", ""):
        return None
    if text == "Tr":
        return 0
    value = round(float(text), 4)
    return int(value) if value == int(value) else value


def total_sugars(cells):
    """None without any measured sugar. Next to measured ones a '-' adds nothing, as in the total (計) of the table."""
    measured = [value for letter, _ in SUGARS.values() if (value := number(cells.get(letter))) is not None]
    return round(sum(measured), 1) if measured else None


def other_names(note):
    """The 別名 (other names) of the notes column."""
    found = re.search(r"別名[：:]([^\n]*)", note)
    if not found:
        return []
    names = (re.sub(r"[（(].*?[）)]|(を含む|等)$", "", part).strip(" 　") for part in re.split("[、，､,]", found.group(1)))
    return [name for name in names if name]


def main(main_path, fatty_path, carbohydrate_path):
    root = Path(__file__).resolve().parents[2]
    table = read_table(main_path, NUTRIENTS)
    fatty = read_table(fatty_path, {"saturatedFat": SATURATED_FAT})
    carbohydrates = read_table(carbohydrate_path, SUGARS)
    lines = (Path(__file__).parent / "names.tsv").read_text("utf-8").splitlines()
    names = {code: rest for code, *rest in (line.split("\t") for line in lines)}
    if names.keys() != table.keys():
        sys.exit(f"names.tsv and the table differ: {sorted(names.keys() ^ table.keys())}")

    columns = ["code", "group", "nameVi", "nameJa", "original", "also", *NUTRIENTS, "saturatedFat", "sugars"]
    foods, left_out = [], []
    for code, (name_vi, name_ja, *also) in names.items():
        cells = table[code]
        original = re.sub(r"[ 　]+", " ", cells["D"]).strip()
        values = {name: number(cells.get(letter)) for name, (letter, _) in NUTRIENTS.items()}
        missing = [name for name in REQUIRED if values[name] is None]
        if missing:
            left_out.append(f"{code} {original}: {', '.join(missing)} not measured")
            continue
        saturated = number(fatty[code].get(SATURATED_FAT[0])) if code in fatty and code not in UNSURE_SATURATED_FAT else None
        noted = [name for name in other_names(cells.get("BJ", "")) if (code, name) not in SKIPPED_NAMES]
        searched = [*(also[0].split("; ") if also and also[0] else []), *noted]
        foods.append([code, code[:2], name_vi, name_ja, original, list(dict.fromkeys(searched)), *values.values(), saturated,
                      total_sugars(carbohydrates.get(code, {}))])

    about = {
        "credit": "日本食品標準成分表（八訂）増補2023年から引用",
        "note": "Processed by this project: selected columns, traces as 0, estimated values as they are, sugars added up "
                "from the seven sugars of the carbohydrate table, shortened Japanese names. The Vietnamese names are our "
                "own translation, not part of the source.",
        "madeBy": "scripts/mext-foods/convert.py",
        "leftOut": left_out,
    }
    to_json = lambda value: json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    rows = ",\n".join(to_json(food) for food in foods)
    (root / "src/meal-planning/mext-foods/data.json").write_text(
        f'{{"about":{json.dumps(about, ensure_ascii=False, indent=1)},\n"columns":{to_json(columns)},\n"foods":[\n{rows}\n]}}\n', "utf-8")
    print(f"{len(foods)} foods written, {len(left_out)} left out:", *left_out, sep="\n  ")


if __name__ == "__main__":
    main(*sys.argv[1:])
