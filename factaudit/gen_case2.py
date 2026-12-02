"""Case 2: a second fictional case with different people, a different mix of planted conflicts and new harmless differences.
Purpose: a generalization check. Case 1 (gen_case.py) was the development set; the compare rules and prompt are frozen before case 2 is scored.

    python -m factaudit.gen_case2 --out case2 --seed 11

Reuses the page renderer and quality tiers from gen_case.py. All people, numbers and addresses are invented.
"""
import argparse, json, os, random
from .gen_case import Page, render, TIERS, F, filler

V = "Valentina Isabel Restrepo Cardona"
G = "Gregory Alan Pierce"
L = "Lucia Pierce Restrepo"
S = "Samuel Pierce Restrepo"

def build(rng):
    docs = []
    def doc(i, file, doctype, lang, tier, pages, title):
        docs.append(dict(id=f"D{i:02d}", file=file, doc_type=doctype, lang=lang, tier=tier, pages=pages, title=title))

    # D01 birth certificate (ES)
    p = Page("REGISTRO CIVIL DE NACIMIENTO", "es")
    p.row("Nombre", V, F("full_name", V, V))
    p.row("Fecha de nacimiento", "12 de mayo de 1988", F("date_of_birth", V, "12 de mayo de 1988"))
    p.row("Lugar de nacimiento", "Medellín, Antioquia", F("place_of_birth", V, "Medellín, Antioquia"))
    p.row("Madre", "Gloria Cardona Zapata", F("mother_name", V, "Gloria Cardona Zapata")); p.space()
    filler(p, rng, 1, "es")
    doc(1, "01_registro_nacimiento_Valentina.pdf", "birth_certificate", "es", "scan150", [p], "Registro civil de nacimiento")

    # D02 passport
    p = Page("PASAPORTE / PASSPORT", "es")
    p.row("Nombre / Name", "VALENTINA ISABEL RESTREPO CARDONA", F("full_name", V, "VALENTINA ISABEL RESTREPO CARDONA"))
    p.row("Fecha de nacimiento / Date of birth", "12 MAY 1988", F("date_of_birth", V, "12 MAY 1988"))
    p.row("Lugar de nacimiento / Place of birth", "MEDELLIN, ANT.", F("place_of_birth", V, "MEDELLIN, ANT."))
    p.row("Pasaporte No. / Passport No.", "AT1204567", F("passport_number", V, "AT1204567"))
    doc(2, "02_passport_bio_page.jpg", "passport", "es", "photo", [p], "Pasaporte")

    # D03 marriage certificate (ES)
    p = Page("REGISTRO CIVIL DE MATRIMONIO", "es")
    p.row("Contrayente", V, F("full_name", V, V))
    p.row("Contrayente", G, F("full_name", G, G))
    p.row("Fecha de matrimonio", "9 de septiembre de 2019", F("marriage_date", V, "9 de septiembre de 2019")); p.space()
    filler(p, rng, 1, "es")
    doc(3, "03_marriage_record.pdf", "marriage_certificate", "es", "scan150", [p], "Registro de matrimonio")

    # D04 I-130 (6 pages)
    pages = []
    p = Page("Form I-130, Petition for Alien Relative")
    p.row("Petitioner name", "Gregory A. Pierce", F("full_name", G, "Gregory A. Pierce"))
    p.row("Beneficiary name", V, F("full_name", V, V))
    p.row("Beneficiary date of birth", "05/12/1988", F("date_of_birth", V, "05/12/1988"))
    p.row("Beneficiary place of birth", "Medellín, Antioquia, Colombia", F("place_of_birth", V, "Medellín, Antioquia, Colombia")); pages.append(p)
    p = Page("Form I-130, Part 3: Marriage")
    p.row("Date of marriage", "09/09/2018", F("marriage_date", V, "09/09/2018"))
    p.row("Beneficiary's mother", "Gloria Cardona Zapata", F("mother_name", V, "Gloria Cardona Zapata")); filler(p, rng, 2); pages.append(p)
    p = Page("Form I-130, Part 4: Children of the Beneficiary")
    p.row("Child 1", f"{L}, born 08/21/2014", F("child", V, L))
    p.row("Child 2", f"{S}, born 03/29/2016", F("child", V, S))
    p.row("Child 1 date of birth", "08/21/2014", F("date_of_birth", L, "08/21/2014"))
    p.row("Child 2 date of birth", "03/29/2016", F("date_of_birth", S, "03/29/2016"))
    p.row("Physical address history", "17 Birch Road, Plano, TX 75074: from 10/2016 to 03/2018",
          F("residence", V, "17 Birch Road, Plano, TX 75074", "10/2016", "03/2018")); pages.append(p)
    for k in range(3):
        p = Page(f"Form I-130, Part {5 + k}"); filler(p, rng, 3); pages.append(p)
    doc(4, "04_I-130_petition.pdf", "i130", "en", "clean", pages, "Form I-130")

    # D05 I-485 (12 pages)
    pages = []
    p = Page("Form I-485, Application to Adjust Status")
    p.row("Applicant name", "Valentina Isabel Restrepo Cardona", F("full_name", V, "Valentina Isabel Restrepo Cardona"))
    p.row("Date of birth", "May 12, 1989", F("date_of_birth", V, "May 12, 1989"))
    p.row("Place of birth", "Medellin, Antioquia, Colombia", F("place_of_birth", V, "Medellin, Antioquia, Colombia"))
    p.row("Passport number", "AT1204568", F("passport_number", V, "AT1204568"))
    p.row("Mother's name", "Gloria Cardona Zapata", F("mother_name", V, "Gloria Cardona Zapata")); pages.append(p)
    p = Page("Form I-485, Part 2: Arrival")
    p.row("Date of last arrival", "10/14/2016", F("entry_date", V, "10/14/2016")); filler(p, rng, 2); pages.append(p)
    p = Page("Form I-485, Part 3: Children")
    p.row("Child 1", f"{L}, born 08/21/2014", F("child", V, L))
    p.row("Child 2", f"{S}, born 03/09/2016", F("child", V, S))
    p.row("Child 1 date of birth", "08/21/2014", F("date_of_birth", L, "08/21/2014"))
    p.row("Child 2 date of birth", "03/09/2016", F("date_of_birth", S, "03/09/2016")); pages.append(p)
    p = Page("Form I-485, Part 4: Address History")
    p.row("Address 1", "17 Birch Road, Plano, Texas 75074: 10/01/2016 to 03/31/2018",
          F("residence", V, "17 Birch Road, Plano, Texas 75074", "10/01/2016", "03/31/2018"))
    p.row("Address 2", "2210 Maple Court, Apartment 4, Dallas, Texas 75201: 09/01/2018 to 12/31/2019",
          F("residence", V, "2210 Maple Court, Apartment 4, Dallas, Texas 75201", "09/01/2018", "12/31/2019"))
    p.row("Address 3", "905 Cedar Lane, Dallas, Texas 75204: 08/2019 to present",
          F("residence", V, "905 Cedar Lane, Dallas, Texas 75204", "08/2019", "present")); pages.append(p)
    p = Page("Form I-485, Part 5: Employment History")
    p.row("Employer 1", "Lone Star Catering, Dallas, TX: 09/05/2017 to 11/30/2021",
          F("employment", V, "Lone Star Catering", "09/05/2017", "11/30/2021")); pages.append(p)
    for k in range(7):
        p = Page(f"Form I-485, Part {6 + k}"); filler(p, rng, 3); pages.append(p)
    doc(5, "05_I-485_application.pdf", "i485", "en", "clean", pages, "Form I-485")

    # D06 I-94
    p = Page("I-94 Arrival/Departure Record")
    p.row("Name", "RESTREPO CARDONA, VALENTINA ISABEL", F("full_name", V, "RESTREPO CARDONA, VALENTINA ISABEL"))
    p.row("Date of entry", "10/04/2016", F("entry_date", V, "10/04/2016"))
    p.row("Passport number", "AT1204567", F("passport_number", V, "AT1204567"))
    p.row("Class of admission", "B-2")
    doc(6, "06_I-94_record.jpg", "i94", "en", "photo", [p], "I-94")

    # D07 declaration
    pages = []
    p = Page("Declaration of Valentina Isabel Restrepo Cardona")
    p.para("I arrived in the United States in October 2016.", F("entry_date", V, "October 2016"))
    p.para("We were married on September 9, 2019.", F("marriage_date", V, "September 9, 2019")); p.space()
    p.para("I worked at Lone Star Catering from September 2017 until November 2021.",
           F("employment", V, "Lone Star Catering", "September 2017", "November 2021")); pages.append(p)
    for k in range(2):
        p = Page("Declaration (continued)"); filler(p, rng, 3); pages.append(p)
    doc(7, "07_declaration.pdf", "declaration", "en", "clean", pages, "Declaration")

    # D08 lease, Maple Court (6p)
    pages = []
    p = Page("Residential Lease Agreement")
    p.row("Premises", "2210 Maple Ct., Apt. 4, Dallas, TX 75201")
    p.row("Lease term", "September 1, 2018 to December 31, 2019",
          F("residence", V, "2210 Maple Ct., Apt. 4, Dallas, TX 75201", "September 1, 2018", "December 31, 2019")); filler(p, rng, 2); pages.append(p)
    for k in range(5):
        p = Page(f"Lease Agreement, Section {k + 2}"); filler(p, rng, 3); pages.append(p)
    doc(8, "08_lease_Maple_Court.pdf", "lease", "en", "scan150", pages, "Lease")

    # D09 lease, Cedar Lane (2p)
    pages = []
    p = Page("Residential Lease Agreement")
    p.row("Premises", "905 Cedar Lane, Dallas, TX 75204")
    p.row("Lease start", "August 1, 2019",
          F("residence", V, "905 Cedar Lane, Dallas, TX 75204", "August 1, 2019", None)); pages.append(p)
    p = Page("Lease Agreement, Section 2"); filler(p, rng, 3); pages.append(p)
    doc(9, "09_lease_Cedar_Lane.jpg", "lease", "en", "photo", pages, "Lease")

    # D10 / D11 children birth certificates
    for i, (cn, dob, fn) in enumerate([(L, "21 de agosto de 2014", "10_registro_Lucia.jpg"),
                                        (S, "9 de marzo de 2016", "11_registro_Samuel.jpg")]):
        p = Page("REGISTRO CIVIL DE NACIMIENTO", "es")
        p.row("Nombre", "Lucía Pierce Restrepo" if i == 0 else cn)
        p.row("Fecha de nacimiento", dob, F("date_of_birth", cn, dob))
        p.row("Madre", V, F("mother_name", cn, V))
        p.row("Padre", G)
        doc(10 + i, fn, "birth_certificate", "es", "photo" if i == 0 else "scan150", [p], "Registro de nacimiento (hijo/a)")

    # D12 employer letter
    pages = []
    p = Page("Lone Star Catering - Employment Verification")
    p.para("This letter confirms that Valentina I. Restrepo was employed by Lone Star Catering from February 6, 2017 through November 30, 2021.",
           F("employment", V, "Lone Star Catering", "February 6, 2017", "November 30, 2021"))
    p.space(); filler(p, rng, 1); pages.append(p)
    p = Page("Lone Star Catering - Letter (continued)"); filler(p, rng, 2); pages.append(p)
    doc(12, "12_employer_letter.pdf", "employment_letter", "en", "scan150", pages, "Employer letter")

    # D13 bank statements (5p)
    pages = []
    for k in range(5):
        p = Page(f"Bank Statement - Page {k + 1}")
        p.row("Account holder", "Valentina Restrepo")
        filler(p, rng, 3); pages.append(p)
    doc(13, "13_bank_statements.pdf", "bank_statement", "en", "photo", pages, "Bank statements")

    # D14 tax transcript
    pages = []
    for k in range(3):
        p = Page("IRS Tax Return Transcript, Tax Year 2021")
        if k == 0:
            p.row("Taxpayer", "Valentina Restrepo Cardona", F("full_name", V, "Valentina Restrepo Cardona"))
        filler(p, rng, 3); pages.append(p)
    doc(14, "14_tax_transcript_2021.pdf", "tax_transcript", "en", "clean", pages, "Tax transcript")

    # D15 W-2
    p = Page("Form W-2 Wage and Tax Statement 2020")
    p.row("Employee", "Valentina I Restrepo Cardona", F("full_name", V, "Valentina I Restrepo Cardona"))
    p.row("Employer", "Lone Star Catering")
    doc(15, "15_W2_2020.pdf", "w2", "en", "clean", [p], "W-2")

    # D16 medical I-693
    pages = []
    p = Page("Form I-693, Report of Immigration Medical Examination")
    p.row("Applicant", V, F("full_name", V, V))
    p.row("Date of birth", "May 12, 1988", F("date_of_birth", V, "May 12, 1988"))
    p.row("Passport number", "AT1204567", F("passport_number", V, "AT1204567")); pages.append(p)
    p = Page("Form I-693, Part 2"); filler(p, rng, 3); pages.append(p)
    doc(16, "16_I-693_medical.pdf", "i693", "en", "scan150", pages, "I-693")

    # D17 I-864 (6p)
    pages = []
    p = Page("Form I-864, Affidavit of Support")
    p.row("Sponsor", "Gregory Alan Pearce", F("full_name", G, "Gregory Alan Pearce"))
    p.row("Household member 1", V, F("full_name", V, V))
    p.row("Household member 2", f"{L}, born 08/21/2014", F("child", V, L)); pages.append(p)
    for k in range(5):
        p = Page(f"Form I-864, Part {k + 2}"); filler(p, rng, 3); pages.append(p)
    doc(17, "17_I-864_affidavit_of_support.pdf", "i864", "en", "clean", pages, "I-864")

    # D18 cover letter, D19 index
    p = Page("Cover Letter"); filler(p, rng, 4); doc(18, "18_cover_letter.pdf", "cover_letter", "en", "clean", [p], "Cover letter")
    p = Page("Exhibit Index"); filler(p, rng, 3); doc(19, "19_exhibit_index.pdf", "index", "en", "clean", [p], "Exhibit index")

    # D20 receipt notice
    p = Page("Notice of Action (I-797C)")
    p.row("Beneficiary", V, F("full_name", V, V))
    doc(20, "20_I-797_receipt.jpg", "i797", "en", "photo", [p], "I-797")

    # D21 EAD
    p = Page("Employment Authorization Card")
    p.row("Name", "RESTREPO CARDONA, VALENTINA I", F("full_name", V, "RESTREPO CARDONA, VALENTINA I"))
    p.row("Date of birth", "12 MAY 1988", F("date_of_birth", V, "12 MAY 1988"))
    doc(21, "21_EAD_card.jpg", "ead", "en", "photo", [p], "EAD")

    # D22 driver licence
    p = Page("Texas Driver License")
    p.row("Name", "VALENTINA I RESTREPO CARDONA", F("full_name", V, "VALENTINA I RESTREPO CARDONA"))
    p.row("DOB", "05/12/1988", F("date_of_birth", V, "05/12/1988"))
    doc(22, "22_driver_license.jpg", "drivers_license", "en", "photo", [p], "Driver license")

    # D23 pay stubs
    pages = []
    for k in range(2):
        p = Page("Pay Statement - Lone Star Catering")
        p.row("Employee", "Valentina Restrepo Cardona")
        filler(p, rng, 2); pages.append(p)
    doc(23, "23_pay_stubs.pdf", "pay_stub", "en", "scan150", pages, "Pay stubs")

    # D24 certified translation
    p = Page("Certified Translation of Birth Record")
    p.row("Name", V, F("full_name", V, V))
    p.row("Date of birth", "May 12, 1988", F("date_of_birth", V, "May 12, 1988"))
    p.row("Place of birth", "Medellín, Antioquia", F("place_of_birth", V, "Medellín, Antioquia"))
    doc(24, "24_translation_birth_record.pdf", "translation", "en", "clean", [p], "Translation")

    # D25 Colombian national ID
    p = Page("REPUBLICA DE COLOMBIA - CEDULA DE CIUDADANIA", "es")
    p.row("Nombre", "VALENTINA ISABEL RESTREPO CARDONA", F("full_name", V, "VALENTINA ISABEL RESTREPO CARDONA"))
    p.row("Fecha de nacimiento", "12/05/1988", F("date_of_birth", V, "12/05/1988"))
    p.row("Lugar de nacimiento", "MEDELLIN (ANTIOQUIA)", F("place_of_birth", V, "MEDELLIN (ANTIOQUIA)"))
    doc(25, "25_cedula.jpg", "national_id", "es", "photo", [p], "Cédula")
    return docs

CONFLICTS = [
    dict(id="K1", category="date_of_birth", desc="Year of birth 1989 on the I-485 vs 1988 everywhere else",
         side_a=["D05_p1"], side_b=["D01_p1", "D02_p1", "D04_p1", "D16_p1", "D24_p1"]),
    dict(id="K2", category="marriage_date", desc="Marriage 09/09/2018 on the I-130 vs September 9, 2019 on the certificate and declaration",
         side_a=["D04_p2"], side_b=["D03_p1", "D07_p1"]),
    dict(id="K3", category="entry_date", desc="Entry 10/14/2016 on the I-485 vs 10/04/2016 on the I-94 (declaration says October 2016)",
         side_a=["D05_p2"], side_b=["D06_p1"]),
    dict(id="K4", category="passport_number", desc="Passport number AT1204568 on the I-485 vs AT1204567 on passport, I-94, I-693 (last digit)",
         side_a=["D05_p1"], side_b=["D02_p1", "D06_p1", "D16_p1"]),
    dict(id="K5", category="employment", desc="Employment started Feb 6, 2017 per employer letter vs 09/05/2017 on I-485 and September 2017 in declaration",
         side_a=["D12_p1"], side_b=["D05_p5", "D07_p1"]),
    dict(id="K6", category="residence", desc="Cedar Lane lease starts Aug 1, 2019 while the Maple Court lease and I-485 run to Dec 31, 2019 (overlap)",
         side_a=["D09_p1"], side_b=["D05_p4", "D08_p1"]),
    dict(id="K7", category="child", desc="I-864 lists only Lucia; I-130, I-485 and birth certificate show Samuel as well",
         side_a=["D17_p1"], side_b=["D04_p3", "D05_p3", "D11_p1"]),
    dict(id="K8", category="date_of_birth", desc="Samuel's date of birth 03/29/2016 on the I-130 vs 03/09/2016 on the I-485 and 9 de marzo de 2016 on the birth record",
         side_a=["D04_p3"], side_b=["D05_p3", "D11_p1"]),
    dict(id="K9", category="full_name", desc="Sponsor surname Pearce on the I-864 vs Pierce on the marriage record and I-130 (spouse, not the principal)",
         side_a=["D17_p1"], side_b=["D03_p1", "D04_p1"]),
]
GAPS = [dict(id="G1", category="residence", start="2018-04-01", end="2018-08-31",
             desc="No address between the end of the Birch Road stay (03/2018) and the start of Maple Court (09/2018)")]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="case2")
    ap.add_argument("--seed", type=int, default=11)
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
