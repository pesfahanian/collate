"""Case 3: third fictional case, built AFTER compare.py and the prompt were frozen (commit 2d9aca5 + HANDOVER).
It is the clean generalization test: nobody tunes on it before its first score.

    python -m factaudit.gen_case3 --out case3 --seed 23

New people (an Indian-born principal, English-language documents), a different mix of planted conflicts, and new harmless differences,
including a day-first slash date on an English-language document from India (a hard case: the code cannot know the date convention).
Reuses the renderer and quality tiers of gen_case.py. All people, numbers and addresses are invented.
"""
import argparse, json, os, random
from .gen_case import Page, render, TIERS, F, filler

A = "Ananya Sunil Deshmukh"
M = "Marcus Dale Hollis"
R = "Riya Hollis Deshmukh"
V = "Dev Hollis Deshmukh"

def build(rng):
    docs = []
    def doc(i, file, doctype, lang, tier, pages, title):
        docs.append(dict(id=f"D{i:02d}", file=file, doc_type=doctype, lang=lang, tier=tier, pages=pages, title=title))

    # D01 birth certificate issued in India (English, day-first slash date)
    p = Page("CERTIFICATE OF BIRTH - GOVERNMENT OF MAHARASHTRA")
    p.row("Name of child", A, F("full_name", A, A))
    p.row("Date of birth", "05/11/1991", F("date_of_birth", A, "05/11/1991"))
    p.row("Place of birth", "Pune, Maharashtra", F("place_of_birth", A, "Pune, Maharashtra"))
    p.row("Mother's name", "Sunanda Prakash Deshmukh", F("mother_name", A, "Sunanda Prakash Deshmukh"))
    p.row("Father's name", "Sunil Ramesh Deshmukh"); p.space()
    filler(p, rng, 1)
    doc(1, "01_birth_certificate_Ananya.pdf", "birth_certificate", "en", "scan150", [p], "Birth certificate")

    # D02 passport
    p = Page("PASSPORT / REPUBLIC OF INDIA")
    p.row("Surname / Given names", "DESHMUKH, ANANYA SUNIL", F("full_name", A, "DESHMUKH, ANANYA SUNIL"))
    p.row("Date of birth", "05 NOV 1991", F("date_of_birth", A, "05 NOV 1991"))
    p.row("Place of birth", "PUNE", F("place_of_birth", A, "PUNE"))
    p.row("Passport No.", "P4829163", F("passport_number", A, "P4829163"))
    doc(2, "02_passport_bio_page.jpg", "passport", "en", "photo", [p], "Passport")

    # D03 marriage certificate
    p = Page("CERTIFICATE OF MARRIAGE")
    p.row("Spouse", A, F("full_name", A, A))
    p.row("Spouse", M, F("full_name", M, M))
    p.row("Date of marriage", "March 30, 2018", F("marriage_date", A, "March 30, 2018")); p.space()
    filler(p, rng, 1)
    doc(3, "03_marriage_certificate.pdf", "marriage_certificate", "en", "scan150", [p], "Marriage certificate")

    # D04 I-130 (6 pages)
    pages = []
    p = Page("Form I-130, Petition for Alien Relative")
    p.row("Petitioner name", "Marcus D. Hollis", F("full_name", M, "Marcus D. Hollis"))
    p.row("Petitioner date of birth", "04/12/1986", F("date_of_birth", M, "04/12/1986"))
    p.row("Beneficiary name", A, F("full_name", A, A))
    p.row("Beneficiary date of birth", "11/15/1991", F("date_of_birth", A, "11/15/1991"))
    p.row("Beneficiary place of birth", "Pune, Maharashtra, India", F("place_of_birth", A, "Pune, Maharashtra, India")); pages.append(p)
    p = Page("Form I-130, Part 3: Marriage")
    p.row("Date of marriage", "03/30/2018", F("marriage_date", A, "03/30/2018"))
    p.row("Beneficiary's mother", "Sunanda Prakash Deshmukh", F("mother_name", A, "Sunanda Prakash Deshmukh")); filler(p, rng, 2); pages.append(p)
    p = Page("Form I-130, Part 4: Children of the Beneficiary")
    p.row("Child 1", f"{R}, born 02/09/2020", F("child", A, R))
    p.row("Child 2", f"{V}, born 06/14/2022", F("child", A, V))
    p.row("Child 1 date of birth", "02/09/2020", F("date_of_birth", R, "02/09/2020"))
    p.row("Child 2 date of birth", "06/14/2022", F("date_of_birth", V, "06/14/2022"))
    p.row("Physical address history", "88 Willow Street, Apt 2, Columbus, OH 43215: from 09/2017 to 05/2019",
          F("residence", A, "88 Willow Street, Apt 2, Columbus, OH 43215", "09/2017", "05/2019")); pages.append(p)
    for k in range(3):
        p = Page(f"Form I-130, Part {5 + k}"); filler(p, rng, 3); pages.append(p)
    doc(4, "04_I-130_petition.pdf", "i130", "en", "clean", pages, "Form I-130")

    # D05 I-485 (12 pages)
    pages = []
    p = Page("Form I-485, Application to Adjust Status")
    p.row("Applicant name", "Ananya Sunil Deshmukh", F("full_name", A, "Ananya Sunil Deshmukh"))
    p.row("Date of birth", "November 5, 1991", F("date_of_birth", A, "November 5, 1991"))
    p.row("Place of birth", "Pune, Maharashtra, India", F("place_of_birth", A, "Pune, Maharashtra, India"))
    p.row("Passport number", "P4829163", F("passport_number", A, "P4829163"))
    p.row("Mother's name", "Sunita Prakash Deshmukh", F("mother_name", A, "Sunita Prakash Deshmukh")); pages.append(p)
    p = Page("Form I-485, Part 2: Arrival")
    p.row("Date of last arrival", "08/22/2018", F("entry_date", A, "08/22/2018")); filler(p, rng, 2); pages.append(p)
    p = Page("Form I-485, Part 3: Children")
    p.row("Child 1", f"{R}, born 02/09/2020", F("child", A, R))
    p.row("Child 1 date of birth", "02/09/2020", F("date_of_birth", R, "02/09/2020")); pages.append(p)
    p = Page("Form I-485, Part 4: Address History")
    p.row("Address 1", "88 Willow Street, Apartment 2, Columbus, Ohio 43215: 09/01/2017 to 05/31/2019",
          F("residence", A, "88 Willow Street, Apartment 2, Columbus, Ohio 43215", "09/01/2017", "05/31/2019"))
    p.row("Address 2", "1420 Birchwood Drive, Columbus, Ohio 43219: 10/01/2019 to 10/31/2021",
          F("residence", A, "1420 Birchwood Drive, Columbus, Ohio 43219", "10/01/2019", "10/31/2021"))
    p.row("Address 3", "312 Sycamore Avenue, Columbus, Ohio 43214: 08/2021 to present",
          F("residence", A, "312 Sycamore Avenue, Columbus, Ohio 43214", "08/2021", "present")); pages.append(p)
    p = Page("Form I-485, Part 5: Employment History")
    p.row("Employer 1", "Buckeye Dental Group, Columbus, OH: 01/08/2018 to 12/15/2023",
          F("employment", A, "Buckeye Dental Group", "01/08/2018", "12/15/2023")); pages.append(p)
    for k in range(7):
        p = Page(f"Form I-485, Part {6 + k}"); filler(p, rng, 3); pages.append(p)
    doc(5, "05_I-485_application.pdf", "i485", "en", "clean", pages, "Form I-485")

    # D06 I-94
    p = Page("I-94 Arrival/Departure Record")
    p.row("Name", "DESHMUKH, ANANYA SUNIL", F("full_name", A, "DESHMUKH, ANANYA SUNIL"))
    p.row("Date of entry", "08/22/2017", F("entry_date", A, "08/22/2017"))
    p.row("Passport number", "P4829163", F("passport_number", A, "P4829163"))
    p.row("Class of admission", "F-1")
    doc(6, "06_I-94_record.jpg", "i94", "en", "photo", [p], "I-94")

    # D07 declaration
    pages = []
    p = Page("Declaration of Ananya Sunil Deshmukh")
    p.para("I arrived in the United States in August 2017.", F("entry_date", A, "August 2017"))
    p.para("We were married on March 3, 2018.", F("marriage_date", A, "March 3, 2018")); p.space()
    p.para("I have worked at Buckeye Dental Group from January 2018 until December 2023.",
           F("employment", A, "Buckeye Dental Group", "January 2018", "December 2023")); pages.append(p)
    for k in range(2):
        p = Page("Declaration (continued)"); filler(p, rng, 3); pages.append(p)
    doc(7, "07_declaration.pdf", "declaration", "en", "clean", pages, "Declaration")

    # D08 lease Willow Street (5p)
    pages = []
    p = Page("Residential Lease Agreement")
    p.row("Premises", "88 Willow St., Apt. 2, Columbus, OH 43215")
    p.row("Lease term", "September 1, 2017 to May 31, 2019",
          F("residence", A, "88 Willow St., Apt. 2, Columbus, OH 43215", "September 1, 2017", "May 31, 2019")); filler(p, rng, 2); pages.append(p)
    for k in range(4):
        p = Page(f"Lease Agreement, Section {k + 2}"); filler(p, rng, 3); pages.append(p)
    doc(8, "08_lease_Willow_Street.pdf", "lease", "en", "scan150", pages, "Lease")

    # D09 lease Birchwood (4p)
    pages = []
    p = Page("Residential Lease Agreement")
    p.row("Premises", "1420 Birchwood Dr., Columbus, OH 43219")
    p.row("Lease term", "October 1, 2019 to October 31, 2021",
          F("residence", A, "1420 Birchwood Dr., Columbus, OH 43219", "October 1, 2019", "October 31, 2021")); filler(p, rng, 2); pages.append(p)
    for k in range(3):
        p = Page(f"Lease Agreement, Section {k + 2}"); filler(p, rng, 3); pages.append(p)
    doc(9, "09_lease_Birchwood_Drive.pdf", "lease", "en", "scan150", pages, "Lease")

    # D10 lease Sycamore (2p, photo)
    pages = []
    p = Page("Residential Lease Agreement")
    p.row("Premises", "312 Sycamore Avenue, Columbus, OH 43214")
    p.row("Lease start", "August 1, 2021",
          F("residence", A, "312 Sycamore Avenue, Columbus, OH 43214", "August 1, 2021", None)); pages.append(p)
    p = Page("Lease Agreement, Section 2"); filler(p, rng, 3); pages.append(p)
    doc(10, "10_lease_Sycamore_Avenue.jpg", "lease", "en", "photo", pages, "Lease")

    # D11 / D12 children birth certificates
    for i, (cn, dob, fn) in enumerate([(R, "February 9, 2020", "11_birth_certificate_Riya.pdf"),
                                        (V, "June 14, 2022", "12_birth_certificate_Dev.jpg")]):
        p = Page("CERTIFICATE OF LIVE BIRTH")
        p.row("Child's name", cn)
        p.row("Date of birth", dob, F("date_of_birth", cn, dob))
        p.row("Mother", A, F("mother_name", cn, A))
        p.row("Father", M)
        doc(11 + i, fn, "birth_certificate", "en", "clean" if i == 0 else "photo", [p], "Birth certificate (child)")

    # D13 employer letter
    pages = []
    p = Page("Buckeye Dental Group - Employment Verification")
    p.para("This letter confirms that Ananya S. Deshmukh has been employed by Buckeye Dental Group from January 8, 2018 through June 15, 2023.",
           F("employment", A, "Buckeye Dental Group", "January 8, 2018", "June 15, 2023"))
    p.space(); filler(p, rng, 1); pages.append(p)
    p = Page("Buckeye Dental Group - Letter (continued)"); filler(p, rng, 2); pages.append(p)
    doc(13, "13_employer_letter.pdf", "employment_letter", "en", "scan150", pages, "Employer letter")

    # D14 bank statements (4p)
    pages = []
    for k in range(4):
        p = Page(f"Bank Statement - Page {k + 1}")
        p.row("Account holder", "Ananya Deshmukh")
        filler(p, rng, 3); pages.append(p)
    doc(14, "14_bank_statements.pdf", "bank_statement", "en", "photo", pages, "Bank statements")

    # D15 tax transcript
    pages = []
    for k in range(3):
        p = Page("IRS Tax Return Transcript, Tax Year 2022")
        if k == 0:
            p.row("Taxpayer", "Ananya S Deshmukh", F("full_name", A, "Ananya S Deshmukh"))
        filler(p, rng, 3); pages.append(p)
    doc(15, "15_tax_transcript_2022.pdf", "tax_transcript", "en", "clean", pages, "Tax transcript")

    # D16 W-2
    p = Page("Form W-2 Wage and Tax Statement 2022")
    p.row("Employee", "Ananya S Deshmukh", F("full_name", A, "Ananya S Deshmukh"))
    p.row("Employer", "Buckeye Dental Group")
    doc(16, "16_W2_2022.pdf", "w2", "en", "clean", [p], "W-2")

    # D17 I-693
    pages = []
    p = Page("Form I-693, Report of Immigration Medical Examination")
    p.row("Applicant", A, F("full_name", A, A))
    p.row("Date of birth", "November 5, 1991", F("date_of_birth", A, "November 5, 1991"))
    p.row("Passport number", "P4829163", F("passport_number", A, "P4829163")); pages.append(p)
    p = Page("Form I-693, Part 2"); filler(p, rng, 3); pages.append(p)
    doc(17, "17_I-693_medical.pdf", "i693", "en", "scan150", pages, "I-693")

    # D18 I-864 (6p)
    pages = []
    p = Page("Form I-864, Affidavit of Support")
    p.row("Sponsor", M, F("full_name", M, M))
    p.row("Sponsor date of birth", "04/21/1986", F("date_of_birth", M, "04/21/1986"))
    p.row("Household member 1", A, F("full_name", A, A))
    p.row("Household member 2", f"{R}, born 02/09/2020", F("child", A, R))
    p.row("Household member 3", f"{V}, born 06/14/2022", F("child", A, V)); pages.append(p)
    for k in range(5):
        p = Page(f"Form I-864, Part {k + 2}"); filler(p, rng, 3); pages.append(p)
    doc(18, "18_I-864_affidavit_of_support.pdf", "i864", "en", "clean", pages, "I-864")

    # D19 cover letter, D20 index
    p = Page("Cover Letter"); filler(p, rng, 4); doc(19, "19_cover_letter.pdf", "cover_letter", "en", "clean", [p], "Cover letter")
    p = Page("Exhibit Index"); filler(p, rng, 3); doc(20, "20_exhibit_index.pdf", "index", "en", "clean", [p], "Exhibit index")

    # D21 receipt notice
    p = Page("Notice of Action (I-797C)")
    p.row("Beneficiary", A, F("full_name", A, A))
    doc(21, "21_I-797_receipt.jpg", "i797", "en", "photo", [p], "I-797")

    # D22 EAD (name misspelled)
    p = Page("Employment Authorization Card")
    p.row("Name", "DESHMUKH, ANANAYA S", F("full_name", A, "DESHMUKH, ANANAYA S"))
    p.row("Date of birth", "05 NOV 1991", F("date_of_birth", A, "05 NOV 1991"))
    doc(22, "22_EAD_card.jpg", "ead", "en", "photo", [p], "EAD")

    # D23 driver licence
    p = Page("Ohio Driver License")
    p.row("Name", "ANANYA S DESHMUKH", F("full_name", A, "ANANYA S DESHMUKH"))
    p.row("DOB", "11/05/1991", F("date_of_birth", A, "11/05/1991"))
    doc(23, "23_driver_license.jpg", "drivers_license", "en", "photo", [p], "Driver license")

    # D24 pay stubs
    pages = []
    for k in range(2):
        p = Page("Pay Statement - Buckeye Dental Group")
        p.row("Employee", "Ananya Deshmukh")
        filler(p, rng, 2); pages.append(p)
    doc(24, "24_pay_stubs.pdf", "pay_stub", "en", "scan150", pages, "Pay stubs")

    # D25 national ID (unambiguous month name)
    p = Page("UNIQUE IDENTIFICATION CARD - GOVERNMENT OF INDIA")
    p.row("Name", "Ananya Sunil Deshmukh", F("full_name", A, "Ananya Sunil Deshmukh"))
    p.row("Date of birth", "5 Nov 1991", F("date_of_birth", A, "5 Nov 1991"))
    doc(25, "25_national_id.jpg", "national_id", "en", "photo", [p], "National ID")
    return docs

CONFLICTS = [
    dict(id="M1", category="date_of_birth", desc="Date of birth 11/15/1991 on the I-130 vs November 5, 1991 on the passport, I-485, I-693 and EAD (a dropped/added digit)",
         side_a=["D04_p1"], side_b=["D02_p1", "D05_p1", "D17_p1", "D22_p1", "D25_p1"]),
    dict(id="M2", category="marriage_date", desc="Marriage March 3, 2018 in the declaration vs March 30, 2018 on the certificate and I-130",
         side_a=["D07_p1"], side_b=["D03_p1", "D04_p2"]),
    dict(id="M3", category="entry_date", desc="Entry 08/22/2018 on the I-485 vs 08/22/2017 on the I-94 (declaration says August 2017)",
         side_a=["D05_p2"], side_b=["D06_p1", "D07_p1"]),
    dict(id="M4", category="residence", desc="Sycamore Avenue lease starts Aug 1, 2021 while the Birchwood Drive lease and I-485 run to Oct 31, 2021 (overlap)",
         side_a=["D10_p1"], side_b=["D05_p4", "D09_p1"]),
    dict(id="M5", category="employment", desc="Employment ended June 15, 2023 per employer letter vs 12/15/2023 on I-485 and December 2023 in the declaration",
         side_a=["D13_p1"], side_b=["D05_p5", "D07_p1"]),
    dict(id="M6", category="child", desc="I-485 lists only Riya; I-130, I-864 and the birth certificate show Dev as well",
         side_a=["D05_p3"], side_b=["D04_p3", "D18_p1", "D12_p1"]),
    dict(id="M7", category="mother_name", desc="Mother Sunita Prakash Deshmukh on the I-485 vs Sunanda Prakash Deshmukh on the birth certificate and I-130",
         side_a=["D05_p1"], side_b=["D01_p1", "D04_p2"]),
    dict(id="M8", category="full_name", desc="EAD prints ANANAYA vs Ananya on every other document (photographed card)",
         side_a=["D22_p1"], side_b=["D02_p1", "D05_p1", "D06_p1", "D25_p1"]),
    dict(id="M9", category="date_of_birth", desc="Petitioner's date of birth 04/12/1986 on the I-130 vs 04/21/1986 on the I-864 (spouse, not the principal)",
         side_a=["D04_p1"], side_b=["D18_p1"]),
]
GAPS = [dict(id="G1", category="residence", start="2019-06-01", end="2019-09-30",
             desc="No address between the end of the Willow Street lease (05/2019) and the start of Birchwood Drive (10/2019)")]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="case3")
    ap.add_argument("--seed", type=int, default=23)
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
            truth_pages[pid] = dict(doc=d["id"], file=d["file"], doc_type=d["doc_type"], lang="en",
                                    tier=tier, text=pg.text(), facts=pg.facts)
            n += 1
        manifest.append(dict(id=d["id"], file=d["file"], title=d["title"], lang=d["lang"], tier=tier, doc_type_truth=d["doc_type"], pages=mp))
    json.dump(manifest, open(os.path.join(a.out, "manifest.json"), "w"), indent=1)
    json.dump(dict(pages=truth_pages, conflicts=CONFLICTS, gaps=GAPS), open(os.path.join(a.out, "truth.json"), "w"), indent=1, ensure_ascii=False)
    print(f"{len(docs)} files, {n} pages -> {a.out}/ ({len(CONFLICTS)} planted conflicts, {len(GAPS)} planted gap)")

if __name__ == "__main__":
    main()
