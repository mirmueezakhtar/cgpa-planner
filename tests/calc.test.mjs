import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SCALES, gradeFromMarks, pointsFor, semesterGPA, cumulative, requiredGPA, uniformGradeFor,
  projectedCGPA, hecBand, formatGPA, validateScale, normalizeState, emptyState, cgpaTrend, getScale,
} from '../calc.js';

const hec = SCALES.hec;
const course = (code, credits, grade, extra = {}) => ({ id: code + Math.random(), code, name: code, credits, mode: 'grade', grade, ...extra });
const state = (semesters, extra = {}) => ({ ...emptyState(), semesters: semesters.map((courses, i) => ({ id: 's' + i, name: 'S' + i, courses })), ...extra });

test('marks map to HEC letters at the band edges', () => {
  assert.equal(gradeFromMarks(hec, 85), 'A');
  assert.equal(gradeFromMarks(hec, 84.9), 'A-');
  assert.equal(gradeFromMarks(hec, 71), 'B');
  assert.equal(gradeFromMarks(hec, 70), 'B-');
  assert.equal(gradeFromMarks(hec, 50), 'D');
  assert.equal(gradeFromMarks(hec, 49), 'F');
  assert.equal(gradeFromMarks(hec, 101), null);
  assert.equal(gradeFromMarks(hec, 'abc'), null);
});

test('grade points follow the HEC table', () => {
  assert.equal(pointsFor(hec, 'A-'), 3.66);
  assert.equal(pointsFor(hec, 'd+'), 1.3);
  assert.equal(pointsFor(hec, 'Z'), null);
  assert.equal(pointsFor(SCALES.rounded, 'A-'), 3.67);
});

test('semester gpa is credit weighted and skips incomplete rows', () => {
  const g = semesterGPA(hec, { courses: [course('A', 3, 'A'), course('B', 4, 'B'), course('C', 3, ''), course('D', 0, 'A')] });
  assert.equal(g.credits, 7);
  assert.equal(g.gpa.toFixed(4), ((3 * 4 + 4 * 3) / 7).toFixed(4));
});

test('F counts as attempted credits with zero points', () => {
  const g = semesterGPA(hec, { courses: [course('A', 3, 'A'), course('B', 3, 'F')] });
  assert.equal(g.gpa, 2);
});

test('marks mode uses the derived grade', () => {
  const g = semesterGPA(hec, { courses: [course('A', 3, '', { mode: 'marks', marks: 78 })] });
  assert.equal(g.gpa, 3.33);
});

test('repeated course: latest attempt counts by default', () => {
  const s = state([[course('MA-101', 3, 'C'), course('CS-101', 3, 'A')], [course('ma 101', 3, 'B+')]]);
  // codes are compared without case or spaces, but "MA-101" and "ma 101" differ by the dash
  assert.equal(cumulative(s).credits, 9);
  const s2 = state([[course('MA-101', 3, 'C'), course('CS-101', 3, 'A')], [course('ma-101', 3, 'B+')]]);
  const r = cumulative(s2);
  assert.equal(r.credits, 6);
  assert.equal(r.cgpa, (3.33 * 3 + 4 * 3) / 6);
  assert.equal(r.replaced.length, 1);
});

test('repeated course: best attempt policy keeps the higher grade', () => {
  const s = state([[course('X', 3, 'B')], [course('X', 3, 'C')]], { repeatPolicy: 'best' });
  assert.equal(cumulative(s).cgpa, 3);
  const latest = state([[course('X', 3, 'B')], [course('X', 3, 'C')]]);
  assert.equal(cumulative(latest).cgpa, 2);
});

test('courses without a code or name are never merged as repeats', () => {
  const s = state([[{ id: 1, credits: 3, mode: 'grade', grade: 'A' }, { id: 2, credits: 3, mode: 'grade', grade: 'C' }]]);
  assert.equal(cumulative(s).credits, 6);
});

test('sample-like transcript matches a hand calculation', () => {
  const s = state([
    [course('CS-101', 4, 'A-'), course('MA-101', 3, 'C'), course('PH-101', 3, 'B')],
    [course('CS-102', 4, 'B+'), course('MA-101', 3, 'B+')],
  ]);
  const expected = (4 * 3.66 + 3 * 3 + 4 * 3.33 + 3 * 3.33) / 14;
  assert.ok(Math.abs(cumulative(s).cgpa - expected) < 1e-9);
  assert.deepEqual(cgpaTrend(s).map((v) => formatGPA(v)), [formatGPA((4 * 3.66 + 3 * 2 + 3 * 3) / 10), formatGPA(expected)]);
});

test('required gpa: possible, impossible and already reached', () => {
  const ok = requiredGPA({ cgpa: 3.2, credits: 60, target: 3.4, remainingCredits: 60 });
  assert.equal(ok.status, 'possible');
  assert.ok(Math.abs(ok.required - 3.6) < 1e-9);
  const no = requiredGPA({ cgpa: 2.5, credits: 100, target: 3.5, remainingCredits: 30 });
  assert.equal(no.status, 'impossible');
  assert.ok(no.best < 3.5);
  assert.equal(requiredGPA({ cgpa: 3.9, credits: 120, target: 2, remainingCredits: 3 }).status, 'already');
  assert.equal(requiredGPA({ cgpa: 3, credits: 10, target: 3, remainingCredits: 0 }).status, 'invalid');
});

test('required gpa works for a fresh student with no credits', () => {
  const r = requiredGPA({ cgpa: null, credits: 0, target: 3.5, remainingCredits: 130 });
  assert.equal(r.required, 3.5);
});

test('uniform grade suggestion picks the lowest grade that is enough', () => {
  assert.equal(uniformGradeFor(hec, 3.5).letter, 'A-');
  assert.equal(uniformGradeFor(hec, 3.0).letter, 'B');
  assert.equal(uniformGradeFor(hec, 4.1), null);
});

test('projected cgpa', () => {
  assert.equal(projectedCGPA({ cgpa: 3, credits: 30, gpa: 4, remainingCredits: 30 }), 3.5);
});

test('hec band uses the bottom of the band', () => {
  assert.deepEqual(hecBand(3.0), { letter: 'B', min: 71, max: 74 });
  assert.deepEqual(hecBand(3.47), { letter: 'B+', min: 75, max: 79 });
  assert.equal(hecBand(4).min, 85);
  assert.equal(hecBand(null), null);
});

test('rounding vs truncating at a cut-off', () => {
  assert.equal(formatGPA(2.996), '3.00');
  assert.equal(formatGPA(2.996, 'truncate'), '2.99');
  assert.equal(formatGPA(null), '-');
});

test('custom scale validation', () => {
  assert.deepEqual(validateScale(hec.grades), []);
  assert.ok(validateScale([{ letter: 'A', points: 4, min: 80 }, { letter: 'a', points: 3, min: 70 }]).some((e) => e.includes('twice')));
  assert.ok(validateScale([{ letter: '', points: 11, min: 120 }]).length >= 3);
});

test('custom scale is used when selected', () => {
  const s = state([[course('X', 3, 'P')]], { scaleId: 'custom', customScale: { name: 'c', grades: [{ letter: 'P', points: 2.5, min: 50 }, { letter: 'F', points: 0, min: 0 }] } });
  assert.equal(getScale(s).grades.length, 2);
  assert.equal(cumulative(s).cgpa, 2.5);
});

test('normalizeState repairs bad or partial imports', () => {
  const s = normalizeState({ scaleId: 'nope', semesters: [{ courses: [{ credits: '3', grade: 'A' }] }] });
  assert.equal(s.scaleId, 'hec');
  assert.equal(s.semesters[0].name, 'Semester 1');
  assert.equal(s.semesters[0].courses[0].credits, 3);
  assert.equal(normalizeState(null).semesters.length, 0);
});
