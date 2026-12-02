"""Synthetic case generator.
Builds a fictional immigration case folder (page images) plus an answer key.

    python -m factaudit.gen_case --out case --seed 7

Output:
  case/pages/<DOC>_p<N>.png|jpg   page images (3 quality tiers)
  case/manifest.json              documents: file name, language, tier, pages
  case/truth.json                 ground truth: facts per page, page text, planted conflicts, expected gaps
All people, numbers and addresses are invented.
"""
import argparse, json, os, random
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance

_LOCAL_FONTS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "fonts") + os.sep
FD = os.environ.get("FACTAUDIT_FONT_DIR") or (_LOCAL_FONTS if os.path.exists(_LOCAL_FONTS + "DejaVuSans.ttf") else "/usr/share/fonts/truetype/dejavu/")
def font(size, bold=False, serif=False):
    n = ("DejaVuSerif" if serif else "DejaVuSans") + ("-Bold" if bold else "") + ".ttf"
    try:
        return ImageFont.truetype(FD + n, size)
    except OSError:
        return ImageFont.load_default()

# ---------------- filler text (no facts) ----------------
FILL_EN = [
    "The undersigned acknowledges that the information provided is true and correct to the best of their knowledge.",
    "Payments are due on the first day of each month and may be made by check, money order or electronic transfer.",
    "This document is provided for informational purposes and does not modify any term of the agreement.",
    "Please retain this notice for your records. Contact customer service if you believe there is an error.",
    "The tenant shall keep the premises clean and shall notify the landlord promptly of any needed repairs.",
    "Transactions posted after the statement closing date will appear on the following statement.",
    "Attach additional sheets if necessary and sign each sheet. Do not write in the margins of this form.",
    "Any change of mailing address must be reported in writing within ten days of the change.",
]
FILL_ES = [
    "El presente documento se expide a solicitud de la parte interesada para los fines legales que correspondan.",
    "Se hace constar que los datos asentados coinciden con los registros que obran en esta oficina.",
    "Este documento no es válido si presenta tachaduras o enmendaduras.",
]

# ---------------- page model ----------------
class Page:
    def __init__(self, title, lang="en"):
        self.title, self.lang, self.lines, self.facts = title, lang, [], []
    def row(self, label, value, fact=None, size=36):
        text = f"{label}: {value}" if label else value
        self.lines.append(("row", text, size))
        if fact:
            f = dict(fact); f["value_printed"] = value; f["quote"] = text
            self.facts.append(f)
    def para(self, text, fact=None):
        self.lines.append(("para", text, 32))
        if fact:
            f = dict(fact); f["quote"] = text; f.setdefault("value_printed", fact.get("value"))
            self.facts.append(f)
    def space(self):
        self.lines.append(("space", "", 20))
    def text(self):
        return [self.title] + [l[1] for l in self.lines if l[0] != "space"]

def wrap(draw, text, fnt, width):
    out, cur = [], ""
    for w in text.split():
        t = (cur + " " + w).strip()
        if draw.textlength(t, font=fnt) <= width:
            cur = t
        else:
            out.append(cur); cur = w
    if cur: out.append(cur)
    return out

def render(page, doc_label, pno, npages, rng, W=1700, H=2200):
    img = Image.new("RGB", (W, H), (252, 251, 247))
    d = ImageDraw.Draw(img)
    m = 140
    d.text((m, 80), doc_label, font=font(22), fill=(110, 110, 110))
    d.text((W - m - 160, 80), f"Page {pno} of {npages}", font=font(22), fill=(110, 110, 110))
    d.line((m, 125, W - m, 125), fill=(60, 60, 60), width=3)
    y = 170
    for ln in wrap(d, page.title, font(42, True, True), W - 2 * m):
        d.text((m, y), ln, font=font(42, True, True), fill=(20, 20, 20)); y += 60
    y += 30
    for kind, text, size in page.lines:
        if kind == "space":
            y += size; continue
        fnt = font(size, False, kind == "para")
        for ln in wrap(d, text, fnt, W - 2 * m):
            d.text((m, y), ln, font=fnt, fill=(25, 25, 25)); y += int(size * 1.55)
        y += 16
        if y > H - 200:
            break
    d.line((m, H - 140, W - m, H - 140), fill=(160, 160, 160), width=2)
    d.text((m, H - 120), "FICTIONAL SAMPLE DOCUMENT - generated for software testing", font=font(20), fill=(150, 150, 150))
    return img

def tier_clean(img, rng):
    return img, "png"

def tier_scan150(img, rng):
    img = img.convert("L").resize((1275, 1650), Image.LANCZOS)
    img = img.rotate(rng.uniform(-1.2, 1.2), resample=Image.BICUBIC, fillcolor=250)
    noise = Image.effect_noise(img.size, 18).point(lambda v: v)
    img = Image.blend(img, noise, 0.07)
    img = ImageEnhance.Contrast(img).enhance(0.92).filter(ImageFilter.GaussianBlur(0.7))
    return img.convert("RGB"), "jpg"

def tier_photo(img, rng):
    W, H = img.size
    bg = Image.new("RGB", (W + 500, H + 500), (70, 62, 55))
    img = img.rotate(rng.uniform(-3, 3), resample=Image.BICUBIC, expand=True, fillcolor=(70, 62, 55))
    bg.paste(img, (250, 250))
    s = 0.00003 * rng.uniform(0.5, 1.5)
    coeffs = (1, 0.015 * rng.uniform(-1, 1), 0, 0.01 * rng.uniform(-1, 1), 1, 0, s * rng.choice([-1, 1]), s * rng.choice([-1, 1]))
    bg = bg.transform(bg.size, Image.PERSPECTIVE, coeffs, Image.BICUBIC, fillcolor=(70, 62, 55))
    bg = bg.crop((170, 170, bg.size[0] - 170, bg.size[1] - 170)).resize((1500, 1950), Image.LANCZOS)
    grad = Image.linear_gradient("L").resize(bg.size).rotate(rng.choice([0, 90, 180, 270]))
    shade = Image.merge("RGB", (grad, grad, grad)).point(lambda v: 150 + v // 3)
    bg = Image.blend(bg, Image.composite(bg, Image.new("RGB", bg.size, (0, 0, 0)), grad.point(lambda v: 150 + v // 3)), 0.5)
    bg = bg.filter(ImageFilter.GaussianBlur(rng.uniform(0.8, 1.4)))
    noise = Image.effect_noise(bg.size, 22).convert("RGB")
    bg = Image.blend(bg, noise, 0.06)
    return bg, "jpg"

TIERS = {"clean": tier_clean, "scan150": tier_scan150, "photo": tier_photo}

# ---------------- the fictional case ----------------
E = "Elena Marisol Vargas Ortiz"
DAN = "Daniel Whitmore"
SOF = "Sofia Whitmore Vargas"
MAT = "Mateo Whitmore Vargas"

def F(attr, subj, value, start=None, end=None):
    return dict(attribute=attr, subject=subj, value=value, start=start, end=end)

def filler(pg, rng, n, lang="en"):
    pool = FILL_ES if lang == "es" else FILL_EN
    for _ in range(n):
        pg.para(rng.choice(pool)); pg.space()

def build(rng):
    docs = []
    def doc(i, file, doctype, lang, tier, pages, title):
        docs.append(dict(id=f"D{i:02d}", file=file, doc_type=doctype, lang=lang, tier=tier, pages=pages, title=title))

    # D01 birth certificate (ES)
    p = Page("ACTA DE NACIMIENTO", "es")
    p.row("Nombre", E, F("full_name", E, E))
    p.row("Fecha de nacimiento", "3 de abril de 1990", F("date_of_birth", E, "3 de abril de 1990"))
    p.row("Lugar de nacimiento", "Guadalajara, Jalisco", F("place_of_birth", E, "Guadalajara, Jalisco"))
    p.row("Madre", "María Ortiz González", F("mother_name", E, "María Ortiz González")); p.space()
    filler(p, rng, 1, "es")
    doc(1, "01_birth_certificate_Elena.pdf", "birth_certificate", "es", "scan150", [p], "Acta de nacimiento")

    # D02 passport
    p = Page("PASAPORTE / PASSPORT", "es")
    p.row("Nombre / Name", "ELENA MARISOL VARGAS ORTIZ", F("full_name", E, "ELENA MARISOL VARGAS ORTIZ"))
    p.row("Fecha de nacimiento / Date of birth", "03 ABR 1990", F("date_of_birth", E, "03 ABR 1990"))
    p.row("Lugar de nacimiento / Place of birth", "GUADALAJARA, JAL.", F("place_of_birth", E, "GUADALAJARA, JAL."))
    p.row("Pasaporte No. / Passport No.", "G12345678", F("passport_number", E, "G12345678"))
    doc(2, "02_passport_bio_page.jpg", "passport", "es", "photo", [p], "Pasaporte")

    # D03 marriage certificate (ES)
    p = Page("ACTA DE MATRIMONIO", "es")
    p.row("Contrayente", E, F("full_name", E, E))
    p.row("Contrayente", DAN, F("full_name", DAN, DAN))
    p.row("Fecha de matrimonio", "14 de junio de 2021", F("marriage_date", E, "14 de junio de 2021")); p.space()
    filler(p, rng, 1, "es")
    doc(3, "03_marriage_certificate.pdf", "marriage_certificate", "es", "scan150", [p], "Acta de matrimonio")

    # D04 I-130 (7 pages)
    pages = []
    p = Page("Form I-130, Petition for Alien Relative")
    p.row("Petitioner name", "Daniel J. Whitmore", F("full_name", DAN, "Daniel J. Whitmore"))
    p.row("Beneficiary name", E, F("full_name", E, E))
    p.row("Beneficiary date of birth", "03/04/1990", F("date_of_birth", E, "03/04/1990"))
    p.row("Beneficiary place of birth", "Guadalajara, Jalisco, Mexico", F("place_of_birth", E, "Guadalajara, Jalisco, Mexico")); pages.append(p)
    p = Page("Form I-130, Part 3: Marriage")
    p.row("Date of marriage", "07/14/2021", F("marriage_date", E, "07/14/2021"))
    p.row("Beneficiary's mother", "Maria Ortiz Gonzalez", F("mother_name", E, "Maria Ortiz Gonzalez")); filler(p, rng, 2); pages.append(p)
    p = Page("Form I-130, Part 4: Children of the Beneficiary")
    p.row("Child 1", f"{SOF}, born 09/12/2015", F("child", E, SOF))
    p.row("Child 1 date of birth", "09/12/2015", F("date_of_birth", SOF, "09/12/2015"))
    p.row("Physical address history", "450 Oak St., #3, Austin, TX: from 08/2018 to 07/2021",
          F("residence", E, "450 Oak St., #3, Austin, TX", "08/2018", "07/2021")); pages.append(p)
    for k in range(4):
        p = Page(f"Form I-130, Part {5 + k}"); filler(p, rng, 3); pages.append(p)
    doc(4, "04_I-130_petition.pdf", "i130", "en", "clean", pages, "Form I-130")

    # D05 I-485 (14 pages)
    pages = []
    p = Page("Form I-485, Application to Adjust Status")
    p.row("Applicant name", "Helena Marisol Vargas Ortiz", F("full_name", E, "Helena Marisol Vargas Ortiz"))
    p.row("Date of birth", "April 3, 1990", F("date_of_birth", E, "April 3, 1990"))
    p.row("Place of birth", "Tlaquepaque, Jalisco, Mexico", F("place_of_birth", E, "Tlaquepaque, Jalisco, Mexico"))
    p.row("Passport number", "G12345687", F("passport_number", E, "G12345687"))
    p.row("Mother's name", "Maria Ortiz Gonzalez", F("mother_name", E, "Maria Ortiz Gonzalez")); pages.append(p)
    p = Page("Form I-485, Part 2: Arrival")
    p.row("Date of last arrival", "02/12/2018", F("entry_date", E, "02/12/2018")); filler(p, rng, 2); pages.append(p)
    p = Page("Form I-485, Part 3: Children")
    p.row("Child 1", f"{SOF}, born 09/12/2015", F("child", E, SOF))
    p.row("Child 2", f"{MAT}, born 02/20/2017", F("child", E, MAT))
    p.row("Child 1 date of birth", "09/12/2015", F("date_of_birth", SOF, "09/12/2015"))
    p.row("Child 2 date of birth", "02/20/2017", F("date_of_birth", MAT, "02/20/2017")); pages.append(p)
    p = Page("Form I-485, Part 4: Address History")
    p.row("Address 1", "450 Oak Street, Apartment 3, Austin, Texas 78704: 08/01/2018 to 07/31/2021",
          F("residence", E, "450 Oak Street, Apartment 3, Austin, Texas 78704", "08/01/2018", "07/31/2021"))
    p.row("Address 2", "118 Pine Avenue, Austin, Texas 78702: 01/2022 to present",
          F("residence", E, "118 Pine Avenue, Austin, Texas 78702", "01/2022", "present")); pages.append(p)
    p = Page("Form I-485, Part 5: Employment History")
    p.row("Employer 1", "Casa Verde Bakery, Austin, TX: 09/03/2018 to 06/30/2022",
          F("employment", E, "Casa Verde Bakery", "09/03/2018", "06/30/2022")); pages.append(p)
    for k in range(9):
        p = Page(f"Form I-485, Part {6 + k}"); filler(p, rng, 3); pages.append(p)
    doc(5, "05_I-485_application.pdf", "i485", "en", "clean", pages, "Form I-485")

    # D06 I-94
    p = Page("I-94 Arrival/Departure Record")
    p.row("Name", "VARGAS ORTIZ, ELENA MARISOL", F("full_name", E, "VARGAS ORTIZ, ELENA MARISOL"))
    p.row("Date of entry", "02/12/2018", F("entry_date", E, "02/12/2018"))
    p.row("Passport number", "G12345678", F("passport_number", E, "G12345678"))
    p.row("Class of admission", "B-2")
    doc(6, "06_I-94_record.jpg", "i94", "en", "photo", [p], "I-94")

    # D07 declaration
    pages = []
    p = Page("Declaration of Elena Marisol Vargas Ortiz")
    p.para("I came to the United States in March 2018.", F("entry_date", E, "March 2018"))
    p.para("We were married on June 14, 2021.", F("marriage_date", E, "June 14, 2021")); p.space()
    p.para("I worked at Casa Verde Bakery from September 2018 until June 2022.",
           F("employment", E, "Casa Verde Bakery", "September 2018", "June 2022")); pages.append(p)
    for k in range(2):
        p = Page("Declaration (continued)"); filler(p, rng, 3); pages.append(p)
    doc(7, "07_declaration.pdf", "declaration", "en", "clean", pages, "Declaration")

    # D08 lease (8p)
    pages = []
    p = Page("Residential Lease Agreement")
    p.row("Premises", "450 Oak Street, Unit 3, Austin, TX 78704")
    p.row("Lease term", "August 1, 2018 to July 31, 2021",
          F("residence", E, "450 Oak Street, Unit 3, Austin, TX 78704", "August 1, 2018", "July 31, 2021")); filler(p, rng, 2); pages.append(p)
    for k in range(7):
        p = Page(f"Lease Agreement, Section {k + 2}"); filler(p, rng, 3); pages.append(p)
    doc(8, "08_lease_Oak_Street.pdf", "lease", "en", "scan150", pages, "Lease")

    # D09 utility bill
    pages = []
    p = Page("Austin Energy - Account Statement")
    p.row("Account holder", "Elena Vargas", F("full_name", E, "Elena Vargas"))
    p.row("Service address", "118 Pine Avenue, Austin, TX 78702")
    p.row("Service start date", "January 15, 2020",
          F("residence", E, "118 Pine Avenue, Austin, TX 78702", "January 15, 2020", None)); pages.append(p)
    p = Page("Austin Energy - Usage Detail"); filler(p, rng, 3); pages.append(p)
    doc(9, "09_utility_bill_Pine_Ave.jpg", "utility_bill", "en", "photo", pages, "Utility bill")

    # D10 / D11 child birth certs
    for i, (cn, dob, dobp, fn) in enumerate([(SOF, "12 de septiembre de 2015", "09/12/2015", "10_birth_cert_Sofia.jpg"),
                                              (MAT, "20 de febrero de 2017", "02/20/2017", "11_birth_cert_Mateo.jpg")]):
        p = Page("ACTA DE NACIMIENTO", "es")
        p.row("Nombre", cn)
        p.row("Fecha de nacimiento", dob, F("date_of_birth", cn, dob))
        p.row("Madre", E, F("mother_name", cn, E))
        p.row("Padre", DAN)
        doc(10 + i, fn, "birth_certificate", "es", "photo" if i else "scan150", [p], "Acta de nacimiento (hijo/a)")

    # D12 employer letter
    pages = []
    p = Page("Casa Verde Bakery - Employment Verification")
    p.para("This letter confirms that Elena M. Vargas Ortiz was employed by Casa Verde Bakery from September 3, 2018 through March 31, 2022.",
           F("employment", E, "Casa Verde Bakery", "September 3, 2018", "March 31, 2022"))
    p.space(); filler(p, rng, 1); pages.append(p)
    p = Page("Casa Verde Bakery - Letter (continued)"); filler(p, rng, 2); pages.append(p)
    doc(12, "12_employer_letter.pdf", "employment_letter", "en", "scan150", pages, "Employer letter")

    # D13 bank statements (7p)
    pages = []
    for k in range(7):
        p = Page(f"Bank Statement - Page {k + 1}")
        p.row("Account holder", "Elena Vargas Ortiz")
        filler(p, rng, 3); pages.append(p)
    doc(13, "13_bank_statements.pdf", "bank_statement", "en", "photo", pages, "Bank statements")

    # D14 tax transcript
    pages = []
    for k in range(3):
        p = Page("IRS Tax Return Transcript, Tax Year 2022")
        if k == 0:
            p.row("Taxpayer", "Elena Vargas Ortiz", F("full_name", E, "Elena Vargas Ortiz"))
        filler(p, rng, 3); pages.append(p)
    doc(14, "14_tax_transcript_2022.pdf", "tax_transcript", "en", "clean", pages, "Tax transcript")

    # D15 W-2
    p = Page("Form W-2 Wage and Tax Statement 2021")
    p.row("Employee", "Elena M Vargas Ortiz", F("full_name", E, "Elena M Vargas Ortiz"))
    p.row("Employer", "Casa Verde Bakery")
    doc(15, "15_W2_2021.pdf", "w2", "en", "clean", [p], "W-2")

    # D16 medical I-693
    pages = []
    p = Page("Form I-693, Report of Immigration Medical Examination")
    p.row("Applicant", E, F("full_name", E, E))
    p.row("Date of birth", "April 3, 1990", F("date_of_birth", E, "April 3, 1990"))
    p.row("Passport number", "G12345678", F("passport_number", E, "G12345678")); pages.append(p)
    p = Page("Form I-693, Part 2"); filler(p, rng, 3); pages.append(p)
    doc(16, "16_I-693_medical.pdf", "i693", "en", "scan150", pages, "I-693")

    # D17 I-864 (8p)
    pages = []
    p = Page("Form I-864, Affidavit of Support")
    p.row("Sponsor", DAN, F("full_name", DAN, DAN))
    p.row("Household member 1", E, F("full_name", E, E))
    p.row("Household member 2", f"{SOF}, born 09/12/2015", F("child", E, SOF))
    p.row("Household member 3", f"{MAT}, born 02/20/2017", F("child", E, MAT)); pages.append(p)
    for k in range(7):
        p = Page(f"Form I-864, Part {k + 2}"); filler(p, rng, 3); pages.append(p)
    doc(17, "17_I-864_affidavit_of_support.pdf", "i864", "en", "clean", pages, "I-864")

    # D18 cover letter, D19 index
    p = Page("Cover Letter"); filler(p, rng, 4); doc(18, "18_cover_letter.pdf", "cover_letter", "en", "clean", [p], "Cover letter")
    p = Page("Exhibit Index"); filler(p, rng, 3); doc(19, "19_exhibit_index.pdf", "index", "en", "clean", [p], "Exhibit index")

    # D20 receipt notice
    p = Page("Notice of Action (I-797C)")
    p.row("Beneficiary", E, F("full_name", E, E))
    doc(20, "20_I-797_receipt.jpg", "i797", "en", "photo", [p], "I-797")

    # D21 EAD
    p = Page("Employment Authorization Card")
    p.row("Name", "VARGAS ORTIZ, ELENA M", F("full_name", E, "VARGAS ORTIZ, ELENA M"))
    p.row("Date of birth", "03 APR 1990", F("date_of_birth", E, "03 APR 1990"))
    doc(21, "21_EAD_card.jpg", "ead", "en", "photo", [p], "EAD")

    # D22 driver licence
    p = Page("Texas Driver License")
    p.row("Name", "ELENA M VARGAS ORTIZ", F("full_name", E, "ELENA M VARGAS ORTIZ"))
    p.row("DOB", "04/03/1990", F("date_of_birth", E, "04/03/1990"))
    doc(22, "22_driver_license.jpg", "drivers_license", "en", "photo", [p], "Driver license")

    # D23 pay stubs
    pages = []
    for k in range(2):
        p = Page("Pay Statement - Casa Verde Bakery")
        p.row("Employee", "Elena Vargas Ortiz")
        filler(p, rng, 2); pages.append(p)
    doc(23, "23_pay_stubs.pdf", "pay_stub", "en", "scan150", pages, "Pay stubs")

    # D24 certified translation
    p = Page("Certified Translation of Birth Certificate")
    p.row("Name", E, F("full_name", E, E))
    p.row("Date of birth", "April 3, 1990", F("date_of_birth", E, "April 3, 1990"))
    p.row("Place of birth", "Guadalajara, Jalisco", F("place_of_birth", E, "Guadalajara, Jalisco"))
    doc(24, "24_translation_birth_cert.pdf", "translation", "en", "clean", [p], "Translation")

    # D25 Mexican voter ID
    p = Page("INSTITUTO NACIONAL ELECTORAL - CREDENCIAL PARA VOTAR", "es")
    p.row("Nombre", "ELENA MARISOL VARGAS ORTIZ", F("full_name", E, "ELENA MARISOL VARGAS ORTIZ"))
    p.row("Fecha de nacimiento", "03/04/1990", F("date_of_birth", E, "03/04/1990"))
    doc(25, "25_mexican_voter_id.jpg", "national_id", "es", "photo", [p], "INE")
    return docs

CONFLICTS = [
    dict(id="C1", category="date_of_birth", desc="DOB written 03/04/1990 on the I-130 (reads as March 4 in the US) vs April 3, 1990 everywhere else",
         side_a=["D04_p1"], side_b=["D01_p1", "D02_p1", "D24_p1"]),
    dict(id="C2", category="marriage_date", desc="Marriage date 07/14/2021 on the I-130 vs June 14, 2021 on the certificate and declaration",
         side_a=["D04_p2"], side_b=["D03_p1", "D07_p1"]),
    dict(id="C3", category="residence", desc="Utility bill shows 118 Pine Ave service from Jan 15, 2020 while the lease at 450 Oak St runs to Jul 2021 and I-485 says Pine started Jan 2022",
         side_a=["D09_p1"], side_b=["D05_p4", "D08_p1"]),
    dict(id="C4", category="entry_date", desc="Declaration says entered March 2018; I-485 and I-94 say Feb 12, 2018",
         side_a=["D07_p1"], side_b=["D05_p2", "D06_p1"]),
    dict(id="C5", category="employment", desc="Employment ended Mar 31, 2022 per employer letter vs Jun 30, 2022 on I-485 / June 2022 in declaration",
         side_a=["D12_p1"], side_b=["D05_p5", "D07_p1"]),
    dict(id="C6", category="child", desc="I-130 lists only Sofia; I-485, I-864 and birth certificate show Mateo as well",
         side_a=["D04_p3"], side_b=["D05_p3", "D17_p1", "D11_p1"]),
    dict(id="C7", category="full_name", desc="Helena (I-485) vs Elena (all other documents)",
         side_a=["D05_p1"], side_b=["D01_p1", "D02_p1", "D03_p1"]),
    dict(id="C8", category="passport_number", desc="Passport number G12345687 on I-485 vs G12345678 on passport, I-94, I-693 (digit transposition)",
         side_a=["D05_p1"], side_b=["D02_p1", "D06_p1", "D16_p1"]),
    dict(id="C9", category="place_of_birth", desc="Place of birth Tlaquepaque on I-485 vs Guadalajara elsewhere",
         side_a=["D05_p1"], side_b=["D01_p1", "D02_p1", "D04_p1", "D24_p1"]),
]
GAPS = [dict(id="G1", category="residence", start="2021-08-01", end="2021-12-31",
             desc="No address between the end of the Oak St lease and the start of Pine Ave per I-485")]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="case")
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--tiers", default="", help="force one tier for every document (clean|scan150|photo)")
    a = ap.parse_args()
    rng = random.Random(a.seed)
    os.makedirs(os.path.join(a.out, "pages"), exist_ok=True)
    docs = build(rng)
    manifest, truth_pages = [], {}
    n = 0
    for d in docs:
        tier = a.tiers or d["tier"]
        mp = []
        for i, pg in enumerate(d["pages"], 1):
            pid = f"{d['id']}_p{i}"
            img = render(pg, d["file"], i, len(d["pages"]), rng)
            img, ext = TIERS[tier](img, rng)
            fn = f"{pid}.{ext}"
            if ext == "png":
                img.save(os.path.join(a.out, "pages", fn))
            else:
                img.save(os.path.join(a.out, "pages", fn), quality=68 if tier == "photo" else 74)
            mp.append(fn)
            truth_pages[pid] = dict(doc=d["id"], file=d["file"], doc_type=d["doc_type"], lang=pg.lang if d["lang"] != "en" else "en",
                                    tier=tier, text=pg.text(), facts=pg.facts)
            n += 1
        manifest.append(dict(id=d["id"], file=d["file"], title=d["title"], lang=d["lang"], tier=tier, doc_type_truth=d["doc_type"], pages=mp))
    json.dump(manifest, open(os.path.join(a.out, "manifest.json"), "w"), indent=1)
    json.dump(dict(pages=truth_pages, conflicts=CONFLICTS, gaps=GAPS), open(os.path.join(a.out, "truth.json"), "w"), indent=1, ensure_ascii=False)
    print(f"{len(docs)} files, {n} pages -> {a.out}/ ({len(CONFLICTS)} planted conflicts, {len(GAPS)} planted gap)")

if __name__ == "__main__":
    main()
