// GPA/CGPA maths. No DOM here so it can be tested with node --test.

// HEC uniform semester system table (Policy Guidelines, section 13.1).
export const SCALES = {
  hec: {
    name: 'HEC Pakistan (4.00)',
    grades: [
      { letter: 'A', points: 4.0, min: 85 },
      { letter: 'A-', points: 3.66, min: 80 },
      { letter: 'B+', points: 3.33, min: 75 },
      { letter: 'B', points: 3.0, min: 71 },
      { letter: 'B-', points: 2.66, min: 68 },
      { letter: 'C+', points: 2.33, min: 64 },
      { letter: 'C', points: 2.0, min: 61 },
      { letter: 'C-', points: 1.66, min: 58 },
      { letter: 'D+', points: 1.3, min: 54 },
      { letter: 'D', points: 1.0, min: 50 },
      { letter: 'F', points: 0, min: 0 },
    ],
  },
  rounded: {
    name: 'HEC cut-offs, rounded points (3.67, 3.33, ...)',
    grades: [
      { letter: 'A', points: 4.0, min: 85 },
      { letter: 'A-', points: 3.67, min: 80 },
      { letter: 'B+', points: 3.33, min: 75 },
      { letter: 'B', points: 3.0, min: 71 },
      { letter: 'B-', points: 2.67, min: 68 },
      { letter: 'C+', points: 2.33, min: 64 },
      { letter: 'C', points: 2.0, min: 61 },
      { letter: 'C-', points: 1.67, min: 58 },
      { letter: 'D+', points: 1.33, min: 54 },
      { letter: 'D', points: 1.0, min: 50 },
      { letter: 'F', points: 0, min: 0 },
    ],
  },
};

export function getScale(state) {
  if (state.scaleId === 'custom' && state.customScale?.grades?.length) return state.customScale;
  return SCALES[state.scaleId] || SCALES.hec;
}

export function sortedGrades(scale) {
  return [...scale.grades].sort((a, b) => b.min - a.min);
}

export function gradeFromMarks(scale, marks) {
  const m = Number(marks);
  if (!Number.isFinite(m) || m < 0 || m > 100) return null;
  for (const g of sortedGrades(scale)) if (m >= g.min) return g.letter;
  return null;
}

export function pointsFor(scale, letter) {
  const g = scale.grades.find((x) => x.letter.toUpperCase() === String(letter).trim().toUpperCase());
  return g ? g.points : null;
}

// A course counts only when it has credits and a grade we understand.
export function courseResult(scale, course) {
  const credits = Number(course.credits);
  if (!Number.isFinite(credits) || credits <= 0) return null;
  let letter = course.grade;
  if (course.mode === 'marks') letter = gradeFromMarks(scale, course.marks);
  if (!letter) return null;
  const points = pointsFor(scale, letter);
  if (points === null) return null;
  return { letter, points, credits, quality: points * credits };
}

export function semesterGPA(scale, semester) {
  let credits = 0;
  let quality = 0;
  for (const c of semester.courses) {
    const r = courseResult(scale, c);
    if (!r) continue;
    credits += r.credits;
    quality += r.quality;
  }
  return { gpa: credits ? quality / credits : null, credits, quality };
}

function courseKey(course) {
  const code = String(course.code || '').trim().toUpperCase().replace(/\s+/g, '');
  if (code) return 'code:' + code;
  const name = String(course.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return name ? 'name:' + name : null;
}

// Repeated courses: only one attempt counts toward CGPA. HEC leaves the
// exact rule to each university, so both common policies are supported.
export function cumulative(state) {
  const scale = getScale(state);
  const policy = state.repeatPolicy === 'best' ? 'best' : 'latest';
  const attempts = new Map();
  const loose = [];
  state.semesters.forEach((sem, si) => {
    sem.courses.forEach((course, ci) => {
      const r = courseResult(scale, course);
      if (!r) return;
      const entry = { ...r, si, ci, id: course.id };
      const key = courseKey(course);
      if (!key) { loose.push(entry); return; }
      if (!attempts.has(key)) attempts.set(key, []);
      attempts.get(key).push(entry);
    });
  });

  const counted = [...loose];
  const replaced = [];
  for (const list of attempts.values()) {
    let keep = list[list.length - 1];
    if (policy === 'best') keep = list.reduce((a, b) => (b.points > a.points || (b.points === a.points && b.si >= a.si) ? b : a));
    counted.push(keep);
    for (const a of list) if (a !== keep) replaced.push(a.id);
  }
  const credits = counted.reduce((s, x) => s + x.credits, 0);
  const quality = counted.reduce((s, x) => s + x.quality, 0);
  return { cgpa: credits ? quality / credits : null, credits, quality, replaced };
}

// Running CGPA after each semester, for the progress chart.
export function cgpaTrend(state) {
  const out = [];
  for (let i = 0; i < state.semesters.length; i++) {
    const partial = { ...state, semesters: state.semesters.slice(0, i + 1) };
    out.push(cumulative(partial).cgpa);
  }
  return out;
}

export function maxPoints(scale) {
  return Math.max(...scale.grades.map((g) => g.points));
}

// GPA needed over the remaining credit hours to reach the target CGPA.
export function requiredGPA({ cgpa, credits, target, remainingCredits, max = 4 }) {
  const rem = Number(remainingCredits);
  const t = Number(target);
  if (!(rem > 0) || !Number.isFinite(t)) return { required: null, status: 'invalid' };
  const currentQuality = (cgpa || 0) * (credits || 0);
  const required = (t * ((credits || 0) + rem) - currentQuality) / rem;
  const best = (currentQuality + max * rem) / ((credits || 0) + rem);
  const worst = currentQuality / ((credits || 0) + rem);
  let status = 'possible';
  if (required > max + 1e-9) status = 'impossible';
  else if (required <= 0) status = 'already';
  return { required, status, best, worst };
}

// Lowest single grade that, if earned in every remaining course, meets the goal.
export function uniformGradeFor(scale, required) {
  if (required === null) return null;
  const asc = [...scale.grades].sort((a, b) => a.points - b.points);
  return asc.find((g) => g.points >= required - 1e-9) || null;
}

// What CGPA you end up with if you get a given GPA from now on.
export function projectedCGPA({ cgpa, credits, gpa, remainingCredits }) {
  const total = (credits || 0) + Number(remainingCredits);
  if (!(total > 0)) return null;
  return ((cgpa || 0) * (credits || 0) + Number(gpa) * Number(remainingCredits)) / total;
}

// HEC certifies a CGPA at the bottom of its band, e.g. 3.00 -> 71%.
export function hecBand(cgpa) {
  if (cgpa === null || !Number.isFinite(cgpa)) return null;
  const grades = sortedGrades(SCALES.hec);
  for (let i = 0; i < grades.length; i++) {
    const g = grades[i];
    if (cgpa + 1e-9 >= g.points) {
      const upper = i === 0 ? 100 : grades[i - 1].min - 1;
      return { letter: g.letter, min: g.min, max: upper };
    }
  }
  return { letter: 'F', min: 0, max: 49 };
}

// Most transcripts print two decimals. Some truncate instead of rounding,
// which matters right at cut-offs like 2.995.
export function formatGPA(value, mode = 'round') {
  if (value === null || !Number.isFinite(value)) return '-';
  if (mode === 'truncate') return (Math.floor(value * 100 + 1e-9) / 100).toFixed(2);
  return (Math.round(value * 100 + 1e-9) / 100).toFixed(2);
}

export function validateScale(grades) {
  const errors = [];
  const seen = new Set();
  if (!Array.isArray(grades) || !grades.length) errors.push('Add at least one grade.');
  for (const g of grades || []) {
    const letter = String(g.letter || '').trim();
    if (!letter) errors.push('Every grade needs a letter.');
    if (seen.has(letter.toUpperCase())) errors.push(`Grade ${letter} is listed twice.`);
    seen.add(letter.toUpperCase());
    if (!Number.isFinite(Number(g.points)) || g.points < 0 || g.points > 10) errors.push(`Points for ${letter || '?'} must be between 0 and 10.`);
    if (!Number.isFinite(Number(g.min)) || g.min < 0 || g.min > 100) errors.push(`Minimum marks for ${letter || '?'} must be 0 to 100.`);
  }
  return errors;
}

export function emptyState() {
  return {
    version: 1,
    scaleId: 'hec',
    customScale: { name: 'Custom', grades: SCALES.hec.grades.map((g) => ({ ...g })) },
    repeatPolicy: 'latest',
    rounding: 'round',
    semesters: [],
    target: { cgpa: 3.5, remainingCredits: 36 },
  };
}

// Accept older or hand-edited JSON without crashing the app.
export function normalizeState(raw) {
  const base = emptyState();
  if (!raw || typeof raw !== 'object') return base;
  const s = { ...base, ...raw };
  s.target = { ...base.target, ...(raw.target || {}) };
  s.semesters = Array.isArray(raw.semesters) ? raw.semesters.map((sem, i) => ({
    id: sem.id || `s${Date.now()}${i}`,
    name: String(sem.name || `Semester ${i + 1}`),
    courses: Array.isArray(sem.courses) ? sem.courses.map((c, j) => ({
      id: c.id || `c${Date.now()}${i}${j}`,
      name: String(c.name || ''),
      code: String(c.code || ''),
      credits: Number(c.credits) || 0,
      mode: c.mode === 'marks' ? 'marks' : 'grade',
      grade: c.grade || '',
      marks: c.marks ?? '',
    })) : [],
  })) : [];
  if (!SCALES[s.scaleId] && s.scaleId !== 'custom') s.scaleId = 'hec';
  return s;
}
