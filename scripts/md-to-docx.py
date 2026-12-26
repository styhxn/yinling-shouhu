"""把 docs/评审材料/作品介绍文档.md 渲染成同目录的 Word 文档（带图片、表格与图注）。

用法（本机 Python 需要先去掉 PYTHONHOME/PYTHONPATH 以免 3.8 环境污染）：
    env -u PYTHONHOME -u PYTHONPATH python scripts/md-to-docx.py
依赖：python-docx
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_BREAK

ROOT = Path(__file__).resolve().parent.parent
MD_PATH = ROOT / "docs" / "评审材料" / "作品介绍文档.md"
OUT_PATH = ROOT / "docs" / "评审材料" / "作品介绍文档.docx"

CN_FONT = "微软雅黑"
EN_FONT = "Calibri"
MONO_FONT = "Consolas"
GREEN = "12352C"
CELADON = "2F6159"
INK = "222222"
MUTED = "5F706A"
LINE = "C9D6D1"

INLINE_RE = re.compile(r"(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))")


def set_font(run, size=10.5, color=INK, bold=False, font_en=EN_FONT, font_cn=CN_FONT, italic=False):
    run.font.name = font_en
    run.font.size = Pt(size)
    run.font.color.rgb = RGBColor.from_string(color)
    run.bold = bold
    run.italic = italic
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.insert(0, rfonts)
    rfonts.set(qn("w:ascii"), font_en)
    rfonts.set(qn("w:hAnsi"), font_en)
    rfonts.set(qn("w:eastAsia"), font_cn)


def add_inline(par, text, size=10.5, color=INK, bold=False, font_cn=CN_FONT):
    text = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r"\1（\2）", text)
    for token in INLINE_RE.split(text):
        if not token:
            continue
        if token.startswith("**") and token.endswith("**") and len(token) > 4:
            run = par.add_run(token[2:-2])
            set_font(run, size=size, color=color, bold=True, font_cn=font_cn)
        elif token.startswith("`") and token.endswith("`") and len(token) > 2:
            run = par.add_run(token[1:-1])
            set_font(run, size=size - 1, color="23463C", bold=bold, font_en=MONO_FONT, font_cn=font_cn)
        else:
            run = par.add_run(token)
            set_font(run, size=size, color=color, bold=bold, font_cn=font_cn)


def shade(cell, hex_color):
    tcpr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_color)
    tcpr.append(shd)


def set_cell_margins(cell, top=80, bottom=80, left=110, right=110):
    tcpr = cell._tc.get_or_add_tcPr()
    mar = OxmlElement("w:tcMar")
    for key, val in (("top", top), ("left", left), ("bottom", bottom), ("right", right)):
        node = OxmlElement(f"w:{key}")
        node.set(qn("w:w"), str(val))
        node.set(qn("w:type"), "dxa")
        mar.append(node)
    tcpr.append(mar)


def set_table_borders(table):
    tbl = table._tbl
    tblpr = tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single")
        el.set(qn("w:sz"), "4")
        el.set(qn("w:space"), "0")
        el.set(qn("w:color"), LINE)
        borders.append(el)
    tblpr.append(borders)


def shade_paragraph(par, hex_color, left_border_color=GREEN):
    ppr = par._p.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_color)
    ppr.append(shd)
    pbdr = OxmlElement("w:pBdr")
    left = OxmlElement("w:left")
    left.set(qn("w:val"), "single")
    left.set(qn("w:sz"), "18")
    left.set(qn("w:space"), "8")
    left.set(qn("w:color"), left_border_color)
    pbdr.append(left)
    ppr.append(pbdr)


def add_page_number_footer(section):
    par = section.footer.paragraphs[0]
    par.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = par.add_run()
    set_font(run, size=9, color=MUTED)
    fld_begin = OxmlElement("w:fldChar")
    fld_begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = " PAGE "
    fld_end = OxmlElement("w:fldChar")
    fld_end.set(qn("w:fldCharType"), "end")
    run._r.append(fld_begin)
    run._r.append(instr)
    run._r.append(fld_end)


def add_heading(doc, text, level, chapter_index=None):
    par = doc.add_paragraph()
    fmt = par.paragraph_format
    if level == 1:
        fmt.space_before = Pt(18)
        fmt.space_after = Pt(8)
        add_inline(par, text, size=18, color=GREEN, bold=True)
    elif level == 2:
        fmt.space_before = Pt(12)
        fmt.space_after = Pt(4)
        add_inline(par, text, size=13.5, color=CELADON, bold=True)
    else:
        fmt.space_before = Pt(8)
        fmt.space_after = Pt(2)
        add_inline(par, text, size=11.5, color=INK, bold=True)
    fmt.keep_with_next = True
    return par


def add_table(doc, rows):
    if not rows:
        return
    cols = max(len(r) for r in rows)
    table = doc.add_table(rows=len(rows), cols=cols)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = True
    set_table_borders(table)
    for r_idx, row in enumerate(rows):
        for c_idx in range(cols):
            cell = table.cell(r_idx, c_idx)
            cell.text = ""
            par = cell.paragraphs[0]
            par.paragraph_format.space_after = Pt(0)
            par.paragraph_format.line_spacing = 1.25
            text = row[c_idx] if c_idx < len(row) else ""
            add_inline(par, text, size=9.5, color=GREEN if r_idx == 0 else INK, bold=(r_idx == 0))
            set_cell_margins(cell)
            if r_idx == 0:
                shade(cell, "E8F3EE")
    # 表后留白
    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_after = Pt(2)


def parse_table_row(line: str) -> list[str]:
    body = line.strip()
    if body.startswith("|"):
        body = body[1:]
    if body.endswith("|"):
        body = body[:-1]
    return [c.strip() for c in body.split("|")]


def is_divider_row(cells: list[str]) -> bool:
    return all(re.fullmatch(r":?-{2,}:?", c.replace(" ", "")) for c in cells if c) and any("-" in c for c in cells)


def build():
    md = MD_PATH.read_text(encoding="utf-8")
    lines = md.splitlines()

    doc = Document()
    sec = doc.sections[0]
    sec.page_width = Inches(8.27)
    sec.page_height = Inches(11.69)
    for attr in ("top_margin", "bottom_margin", "left_margin", "right_margin"):
        setattr(sec, attr, Inches(0.85))
    add_page_number_footer(sec)

    # Normal 样式
    normal = doc.styles["Normal"]
    normal.font.name = EN_FONT
    normal.font.size = Pt(10.5)
    normal.element.rPr.rFonts.set(qn("w:eastAsia"), CN_FONT)
    normal.paragraph_format.line_spacing = 1.6
    normal.paragraph_format.space_after = Pt(4)

    i = 0
    n = len(lines)
    in_code = False
    code_lines: list[str] = []
    first_h1_done = False

    while i < n:
        raw = lines[i]
        line = raw.rstrip()
        stripped = line.strip()
        i += 1

        if stripped.startswith("```"):
            if not in_code:
                in_code = True
                code_lines = []
            else:
                in_code = False
                par = doc.add_paragraph()
                par.paragraph_format.line_spacing = 1.2
                par.paragraph_format.space_after = Pt(6)
                run = par.add_run("\n".join(code_lines))
                set_font(run, size=9, color="23463C", font_en=MONO_FONT)
            continue
        if in_code:
            code_lines.append(raw)
            continue
        if not stripped:
            continue
        if re.fullmatch(r"-{3,}", stripped):
            continue

        m = re.match(r"^(#{1,4})\s+(.*)$", stripped)
        if m:
            level = len(m.group(1))
            text = m.group(2).strip()
            if level == 1 and not first_h1_done:
                first_h1_done = True
                par = doc.add_paragraph()
                par.alignment = WD_ALIGN_PARAGRAPH.CENTER
                par.paragraph_format.space_before = Pt(6)
                par.paragraph_format.space_after = Pt(4)
                add_inline(par, text, size=24, color=GREEN, bold=True)
            else:
                add_heading(doc, text, max(1, level - 1))
            continue

        # 图片
        mi = re.match(r"^!\[([^\]]*)\]\(([^)]+)\)\s*$", stripped)
        if mi:
            alt, rel = mi.group(1), mi.group(2)
            img_path = (MD_PATH.parent / rel).resolve()
            # python-docx 不支持 SVG，架构图在 Word 里用同名 PNG
            if img_path.suffix.lower() == ".svg":
                png_alt = img_path.with_suffix(".png")
                if png_alt.exists():
                    img_path = png_alt
            if img_path.exists():
                par = doc.add_paragraph()
                par.alignment = WD_ALIGN_PARAGRAPH.CENTER
                par.paragraph_format.space_before = Pt(8)
                par.paragraph_format.space_after = Pt(2)
                run = par.add_run()
                run.add_picture(str(img_path), width=Inches(6.1))
            else:
                print(f"[warn] 图片不存在：{img_path}", file=sys.stderr)
            continue

        # 引用
        if stripped.startswith(">"):
            quote_lines = [stripped.lstrip(">").strip()]
            while i < n and lines[i].strip().startswith(">"):
                quote_lines.append(lines[i].strip().lstrip(">").strip())
                i += 1
            par = doc.add_paragraph()
            par.paragraph_format.left_indent = Inches(0.12)
            par.paragraph_format.space_before = Pt(6)
            par.paragraph_format.space_after = Pt(10)
            add_inline(par, " ".join(x for x in quote_lines if x), size=10.5, color=GREEN)
            shade_paragraph(par, "F1F6F3")
            continue

        # 表格
        if stripped.startswith("|") and stripped.endswith("|"):
            rows = [parse_table_row(stripped)]
            while i < n and lines[i].strip().startswith("|") and lines[i].strip().endswith("|"):
                rows.append(parse_table_row(lines[i].strip()))
                i += 1
            rows = [r for r in rows if not is_divider_row(r)]
            add_table(doc, rows)
            continue

        # 列表
        bullet = re.match(r"^[-*]\s+(.*)$", stripped)
        if bullet:
            par = doc.add_paragraph(style="List Bullet")
            par.paragraph_format.space_after = Pt(2)
            par.paragraph_format.line_spacing = 1.55
            add_inline(par, bullet.group(1))
            continue
        num = re.match(r"^\d+[.)]\s+(.*)$", stripped)
        if num:
            par = doc.add_paragraph(style="List Number")
            par.paragraph_format.space_after = Pt(2)
            par.paragraph_format.line_spacing = 1.55
            add_inline(par, num.group(1))
            continue

        # 图注（整行斜体 *...*）
        cap = re.fullmatch(r"\*([^*]+)\*", stripped)
        if cap:
            par = doc.add_paragraph()
            par.alignment = WD_ALIGN_PARAGRAPH.CENTER
            par.paragraph_format.space_after = Pt(12)
            run = par.add_run(cap.group(1))
            set_font(run, size=9, color=MUTED, italic=True)
            continue

        # 普通段落
        par = doc.add_paragraph()
        par.paragraph_format.line_spacing = 1.6
        par.paragraph_format.space_after = Pt(6)
        add_inline(par, stripped)

    doc.save(str(OUT_PATH))
    print(f"已生成 {OUT_PATH}（段落 {len(doc.paragraphs)}、表格 {len(doc.tables)}）")


if __name__ == "__main__":
    build()
