# CGPA Planner

**Use it here: https://mirmueezakhtar.github.io/cgpa-planner/**

[![tests](https://github.com/mirmueezakhtar/cgpa-planner/actions/workflows/tests.yml/badge.svg)](https://github.com/mirmueezakhtar/cgpa-planner/actions/workflows/tests.yml)

A GPA and CGPA calculator for students at Pakistani universities. It uses the HEC 4.00 grading table by default, handles repeated courses properly, and answers the question everyone actually has: *what GPA do I need from now on to reach my target CGPA?*

It is one static page. No sign up, no server, no ads. Your data stays in your browser, and it works offline once it's loaded.

<img src="docs/screenshot.png" alt="CGPA Planner with four semesters of sample data" width="380">

## Features

- Semester by semester entry: course name, code, credit hours, and either a **letter grade** or **marks in %** (converted with the grade table)
- Semester GPA and running CGPA, with a small chart of your CGPA after each semester
- **Repeated courses**: if the same course code appears again, only one attempt counts. You choose *latest* or *best* attempt, because universities differ
- **Target planner**: enter a target CGPA and the credit hours you still have. It tells you the GPA you need, the lowest grade that gets you there if you got it in every course, and the best and worst CGPA still possible
- **What-if slider**: "if I get a 3.2 from now on, where do I end up?"
- HEC percentage band for your CGPA (HEC certifies a CGPA at the bottom of its band, so 3.00 is 71%, not 75%)
- Grading scales: HEC table, HEC cut-offs with rounded points (3.67, 3.33...) used by some universities, or your own custom table
- Rounded or truncated display (some transcripts truncate, which matters at 2.995)
- Saves automatically in the browser, export/import as JSON, print or save as PDF
- Works on phones, dark mode, installable

## Why I made it

Every semester my class group fills up with the same questions: "agar is semester 3.5 aaye to CGPA kitna hoga?", "repeat wala course kaise count hota hai?". Most online calculators are American (no HEC table, credit hours don't work the same way), only do one semester, or are covered in ads. I wanted one page I could share in the group that does the whole thing, including the "what do I need" maths.

## How to use

1. Open the page. Press **Load sample** if you want to see how it looks with data first.
2. Add your semesters and courses. Use the **%** button on a row to type marks instead of a grade.
3. Give repeated courses the same course code as the first attempt. The older (or worse) attempt gets struck through with "not counted".
4. Scroll to **Target planner**, enter your target and the credit hours left (check your degree plan; BS programs in Pakistan are usually 120 to 140 credit hours in total).
5. **Export** to keep a backup. **Print / PDF** gives a clean printout of your courses and results.

## Grade table (HEC default)

From HEC's Policy Guidelines for the Uniform Semester System:

| Marks % | Grade | Points |
|---|---|---|
| 85 and above | A | 4.00 |
| 80 - 84 | A- | 3.66 |
| 75 - 79 | B+ | 3.33 |
| 71 - 74 | B | 3.00 |
| 68 - 70 | B- | 2.66 |
| 64 - 67 | C+ | 2.33 |
| 61 - 63 | C | 2.00 |
| 58 - 60 | C- | 1.66 |
| 54 - 57 | D+ | 1.30 |
| 50 - 53 | D | 1.00 |
| below 50 | F | 0.00 |

Many universities change this a little (A+ at 90, 3.67 instead of 3.66, different cut-offs). If yours does, pick **Custom** and edit the table under "Grade table".

## The maths

```
semester GPA = sum(points x credit hours) / sum(credit hours)
CGPA         = same thing over all semesters, counting each repeated course once
```

F grades count as attempted credit hours with 0 points. Courses with no grade or no credit hours are skipped.

Required GPA for a target:

```
required = (target x (credits_done + credits_left) - CGPA x credits_done) / credits_left
```

If `required` is above 4.00 the target can't be reached in those credit hours, and the page shows the highest CGPA you can still get. If it's 0 or below, you're safe whatever happens.

Example with the sample data: CGPA 3.47 over 52 credit hours, target 3.50 with 36 credit hours left:

```
required = (3.50 x 88 - 3.47 x 52) / 36 = 3.54   ->  A- or better in every course
```

(The page uses the unrounded CGPA, so its answer can differ from hand maths in the last digit.)

## Run locally

```bash
git clone https://github.com/mirmueezakhtar/cgpa-planner
cd cgpa-planner
python -m http.server 8000
# open http://localhost:8000
```

No build step. The calculation code is in `calc.js` and has no DOM code, so you can reuse it.

## Tests

```bash
npm test     # Node 22, no packages to install
```

18 tests cover the HEC band edges, credit weighting, F grades, marks mode, both repeat policies, the required-GPA cases (possible, impossible, already safe, no credits yet), rounding vs truncating, custom scales and importing broken JSON.

## Compared to other calculators

- **University portals** (LMS / CMS) show your official CGPA, but can't do "what if" or target planning.
- **Generic GPA calculators** online usually do one semester, use US grade points, and don't know how repeats work here. This one is built around the HEC table and Pakistani transcripts.

## Limitations

- Your university's rule is final. Some universities count both attempts of a repeated course, some cap the repeat grade, some exclude certain courses (like non-credit Quran courses) from CGPA. This page can't know that.
- Repeats are matched by course code (ignoring case and spaces). If a course code changed between catalogues, give both rows the same code yourself.
- Data is stored only in this browser. Clearing site data deletes it, so export a backup.

## Project layout

```
index.html   page structure
app.js       rendering, events, saving, sample data
calc.js      all calculations (pure functions)
style.css    layout, dark mode, print styles
sw.js        offline cache
tests/       node --test suite
```

## Things I want to add

- Import a transcript by pasting it from the university portal
- Per-course "what grade do I need" given the remaining courses and their credit hours
- Urdu interface
- Share a read-only link to a plan

## License

MIT, see [LICENSE](LICENSE).
