"""Makes the sample files in test/files. Only needed when they change: python3 make-files.py (openpyxl, python-docx, reportlab)."""
import datetime, io, os, struct, zlib
import docx, openpyxl
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt, RGBColor
from openpyxl.chart import BarChart, Reference
from openpyxl.comments import Comment
from openpyxl.formatting.rule import CellIsRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.table import Table
from openpyxl.workbook.defined_name import DefinedName

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), "files"))


def picture():
    raw = b"".join(b"\0" + b"\x9d\x5c\xff" * 40 for _ in range(20))
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    return io.BytesIO(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 40, 20, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


wb = openpyxl.Workbook()
s = wb.active
s.title = "Budget"
s.append(["Item", "Cost", "Count", "Total", "Date"])
for i, (n, c, k) in enumerate([("Rent", 850, 1), ("Food", 12.5, 30), ("Bus & tram", 2.75, 44), ("Books", 19.99, 3)]):
    s.append([n, c, k, f"=B{i+2}*C{i+2}", datetime.date(2026, 1 + i, 15)])
s["A7"], s["D7"] = "Sum", "=SUM(D2:D5)"
for c in s[1]:
    c.font, c.fill, c.alignment = Font(bold=True, color="FFFFFF"), PatternFill("solid", fgColor="3F1E73"), Alignment(horizontal="center")
for r in range(2, 8):
    s.cell(r, 2).number_format = s.cell(r, 4).number_format = '#,##0.00'
    s.cell(r, 5).number_format = "yyyy-mm-dd"
s["D7"].border = Border(top=Side(style="thin"), bottom=Side(style="double"))
s["G2"] = "A long note that wraps over several lines in its cell"
s["G2"].alignment = Alignment(wrap_text=True, vertical="top")
s.merge_cells("G2:H5")
s.freeze_panes = "B2"
s.column_dimensions["A"].width = 24
s.conditional_formatting.add("D2:D5", CellIsRule(operator="greaterThan", formula=["100"], fill=PatternFill("solid", bgColor="F2A6A6")))
dv = DataValidation(type="list", formula1='"Yes,No"'); dv.add("C2:C5"); s.add_data_validation(dv)
ch = BarChart(); ch.add_data(Reference(s, min_col=4, min_row=1, max_row=5), titles_from_data=True); ch.set_categories(Reference(s, min_col=1, min_row=2, max_row=5)); s.add_chart(ch, "J2")
wb.defined_names["Costs"] = DefinedName("Costs", attr_text="Budget!$B$2:$B$5")
o = wb.create_sheet("Other Sheet")
o["A1"], o["B1"] = "From Budget", "=Budget!D7"
o["A2"], o["B2"] = "Average cost", "=AVERAGE(Costs)"
o["A3"], o["B3"] = "Text", "'0012"
t = wb.create_sheet("Table")
for row in [["Name", "Points"], ["Ann", 3], ["Bob", 5]]: t.append(row)
t.add_table(Table(displayName="Points", ref="A1:B3"))
t["A2"].comment = Comment("A remark", "Someone")
wb.save("budget.xlsx")

d = docx.Document()
sec = d.sections[0]
sec.page_width, sec.page_height = Mm(210), Mm(297)
sec.header.paragraphs[0].text = "The header stays"
d.add_heading("Field report", 0)
d.add_heading("First part", 1)
p = d.add_paragraph("Plain, ")
p.add_run("bold").bold = True
p.add_run(", ")
r = p.add_run("italic red"); r.italic = True; r.font.color.rgb = RGBColor(0xE2, 0x4A, 0x4A)
p.add_run(" and ")
r = p.add_run("large"); r.font.size = Pt(20)
p.add_run(".")
c = d.add_paragraph("In the middle"); c.alignment = WD_ALIGN_PARAGRAPH.CENTER
for x in ["One", "Two"]: d.add_paragraph(x, style="List Bullet")
d.add_paragraph("Under two", style="List Bullet 2")
for x in ["First", "Second"]: d.add_paragraph(x, style="List Number")
t = d.add_table(rows=3, cols=3); t.style = "Table Grid"
for i, row in enumerate(t.rows):
    for k, cell in enumerate(row.cells): cell.text = f"R{i+1}C{k+1}"
t.cell(0, 0).merge(t.cell(0, 1))
d.add_picture(picture(), width=Mm(30))
p = d.add_paragraph("See the ")
rid = d.part.relate_to("https://example.org/", "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink", is_external=True)
a = OxmlElement("w:hyperlink"); a.set(qn("r:id"), rid)
run = OxmlElement("w:r"); tx = OxmlElement("w:t"); tx.text = "example page"; run.append(tx); a.append(run); p._p.append(a)
p.add_run(" now.")
f = d.add_paragraph("Page ")
for kind, text in [("begin", None), (None, " PAGE "), ("end", None)]:
    run = f.add_run()
    if kind: e = OxmlElement("w:fldChar"); e.set(qn("w:fldCharType"), kind)
    else: e = OxmlElement("w:instrText"); e.text = text
    run._r.append(e)
d.add_paragraph().add_run().add_break(WD_BREAK.PAGE)
d.add_heading("Second part", 1)
d.add_paragraph("The last words.")
d.save("report.docx")

from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
c = canvas.Canvas("form.pdf", pagesize=A4)
c.setFont("Helvetica", 16); c.drawString(72, 770, "A form with one field"); c.drawString(72, 740, "Purple lobster")
c.acroForm.textfield(name="who", x=72, y=690, width=200, height=24, borderStyle="solid")
c.linkURL("https://example.org/", (72, 640, 200, 660)); c.drawString(72, 645, "A link")
c.showPage(); c.setFont("Helvetica", 16); c.drawString(72, 770, "The second page: lobster again"); c.showPage(); c.save()
from reportlab.lib.pdfencrypt import StandardEncryption
c = canvas.Canvas("locked.pdf", pagesize=A4, encrypt=StandardEncryption("open sesame", canPrint=1)); c.drawString(72, 770, "Secret text"); c.save()
