import {
  getScale, sortedGrades, semesterGPA, cumulative, cgpaTrend, requiredGPA, uniformGradeFor,
  projectedCGPA, hecBand, formatGPA, maxPoints, validateScale, emptyState, normalizeState, courseResult,
} from './calc.js';

const KEY = 'cgpa-planner:v1';
const $ = (sel, root = document) => root.querySelector(sel);
const uid = () => Math.random().toString(36).slice(2, 10);

let state = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalizeState(JSON.parse(raw));
  } catch { /* private mode or broken JSON: start fresh */ }
  const s = emptyState();
  s.semesters.push(newSemester(1));
  return s;
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage full or blocked */ }
}

function newSemester(n) {
  return { id: uid(), name: `Semester ${n}`, courses: [newCourse(), newCourse(), newCourse()] };
}

function newCourse() {
  return { id: uid(), name: '', code: '', credits: 3, mode: 'grade', grade: '', marks: '' };
}

const fmt = (v) => formatGPA(v, state.rounding);

// ---------- rendering ----------

function gradeOptions(scale, selected) {
  const opts = ['<option value="">-</option>'];
  for (const g of sortedGrades(scale)) {
    const sel = g.letter === selected ? ' selected' : '';
    opts.push(`<option value="${esc(g.letter)}"${sel}>${esc(g.letter)} (${g.points.toFixed(2)})</option>`);
  }
  return opts.join('');
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderSemesters() {
  const scale = getScale(state);
  const box = $('#semesters');
  box.innerHTML = '';
  const { replaced } = cumulative(state);
  state.semesters.forEach((sem, si) => {
    const node = $('#tpl-sem').content.firstElementChild.cloneNode(true);
    node.dataset.sem = sem.id;
    $('.sem-name', node).value = sem.name;
    const g = semesterGPA(scale, sem);
    $('.sem-gpa', node).textContent = g.gpa === null ? 'GPA -' : `GPA ${fmt(g.gpa)} · ${g.credits} cr`;
    const body = $('tbody', node);
    for (const c of sem.courses) {
      const tr = document.createElement('tr');
      tr.dataset.course = c.id;
      const r = courseResult(scale, c);
      const isRepeat = replaced.includes(c.id);
      tr.className = isRepeat ? 'replaced' : '';
      const gradeCell = c.mode === 'marks'
        ? `<input class="marks" type="number" min="0" max="100" step="0.5" inputmode="decimal" value="${esc(c.marks)}" placeholder="%" aria-label="Marks percent"><span class="derived">${r ? esc(r.letter) : ''}</span>`
        : `<select class="grade" aria-label="Grade">${gradeOptions(scale, c.grade)}</select>`;
      tr.innerHTML = `
        <td><input class="name" value="${esc(c.name)}" placeholder="Course name" aria-label="Course name">${isRepeat ? '<span class="tag" title="A later or better attempt counts instead">not counted</span>' : ''}</td>
        <td><input class="code" value="${esc(c.code)}" placeholder="CS-101" aria-label="Course code"></td>
        <td><input class="credits" type="number" min="0" max="10" step="0.5" inputmode="decimal" value="${esc(c.credits)}" aria-label="Credit hours"></td>
        <td class="grade-cell">${gradeCell}<button type="button" class="mode no-print" title="Switch between grade and marks">${c.mode === 'marks' ? 'grade' : '%'}</button></td>
        <td class="no-print"><button type="button" class="icon del-course" title="Remove course" aria-label="Remove course">&times;</button></td>`;
      body.append(tr);
    }
    if (!sem.name) $('.sem-name', node).placeholder = `Semester ${si + 1}`;
    box.append(node);
  });
}

function renderSummary() {
  const { cgpa, credits, replaced } = cumulative(state);
  $('#sum-cgpa').textContent = fmt(cgpa);
  $('#sum-credits').textContent = String(credits);
  $('#sum-sems').textContent = String(state.semesters.length);
  const band = state.scaleId === 'hec' ? hecBand(cgpa) : null;
  $('#sum-band').textContent = band ? `${band.letter} (${band.min}%)` : '-';
  $('#sum-note').textContent = replaced.length
    ? `${replaced.length} repeated attempt${replaced.length > 1 ? 's are' : ' is'} not counted (${state.repeatPolicy === 'best' ? 'best' : 'latest'} attempt counts).`
    : '';
  drawTrend();
}

function drawTrend() {
  const svg = $('#trend');
  const pts = cgpaTrend(state).map((v, i) => [i, v]).filter(([, v]) => v !== null);
  if (pts.length < 2) { svg.innerHTML = ''; svg.style.display = 'none'; return; }
  svg.style.display = '';
  const max = maxPoints(getScale(state));
  const w = 300, h = 70, pad = 8;
  const x = (i) => pad + (i / (state.semesters.length - 1)) * (w - pad * 2);
  // zoom to the data so small changes are visible, but keep at least 1 point of range
  const vals = pts.map(([, v]) => v);
  let lo = Math.max(0, Math.min(...vals) - 0.3);
  let hi = Math.min(max, Math.max(...vals) + 0.3);
  if (hi - lo < 1) { const mid = (hi + lo) / 2; lo = Math.max(0, mid - 0.5); hi = Math.min(max, lo + 1); }
  const y = (v) => h - pad - ((v - lo) / (hi - lo)) * (h - pad * 2);
  const d = pts.map(([i, v], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const dots = pts.map(([i, v]) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3"><title>${fmt(v)}</title></circle>`).join('');
  const ref = lo <= 3 && hi >= 3 ? `<line x1="${pad}" x2="${w - pad}" y1="${y(3)}" y2="${y(3)}" class="ref"/>` : '';
  svg.innerHTML = `${ref}<path d="${d}"/>${dots}`;
}

function renderPlanner() {
  const { cgpa, credits } = cumulative(state);
  const scale = getScale(state);
  const max = maxPoints(scale);
  $('#target').value = state.target.cgpa;
  $('#remaining').value = state.target.remainingCredits;
  $('#whatif').max = String(max);
  const out = $('#plan-result');
  const r = requiredGPA({ cgpa, credits, target: state.target.cgpa, remainingCredits: state.target.remainingCredits, max });
  if (r.status === 'invalid') {
    out.className = 'plan-result';
    out.textContent = 'Enter a target and the credit hours you still have to take.';
  } else if (r.status === 'already') {
    out.className = 'plan-result ok';
    out.innerHTML = `You will stay at or above <b>${fmt(Number(state.target.cgpa))}</b> whatever grades you get. Even in the worst case you end on ${fmt(r.worst)}.`;
  } else if (r.status === 'impossible') {
    out.className = 'plan-result bad';
    out.innerHTML = `Not reachable in ${state.target.remainingCredits} credit hours: you would need a GPA of <b>${fmt(r.required)}</b>. The highest CGPA you can reach is <b>${fmt(r.best)}</b>.`;
  } else {
    const g = uniformGradeFor(scale, r.required);
    out.className = 'plan-result';
    out.innerHTML = `You need a GPA of <b>${fmt(r.required)}</b> in the next ${state.target.remainingCredits} credit hours`
      + (g ? `, for example <b>${esc(g.letter)}</b> or better in every course.` : '.')
      + ` Possible range from here: ${fmt(r.worst)} to ${fmt(r.best)}.`;
  }
  updateWhatIf();
}

function updateWhatIf() {
  const { cgpa, credits } = cumulative(state);
  const gpa = Number($('#whatif').value);
  $('#whatif-val').textContent = gpa.toFixed(2);
  const p = projectedCGPA({ cgpa, credits, gpa, remainingCredits: state.target.remainingCredits || 0 });
  $('#whatif-out').textContent = p === null ? '' : `Your CGPA would end at ${fmt(p)} after ${state.target.remainingCredits} more credit hours.`;
}

function renderScaleEditor() {
  const scale = getScale(state);
  const editable = state.scaleId === 'custom';
  const body = $('#scale-body');
  body.innerHTML = '';
  scale.grades.forEach((g, i) => {
    const tr = document.createElement('tr');
    tr.dataset.index = String(i);
    const dis = editable ? '' : ' disabled';
    tr.innerHTML = `<td><input class="g-letter" value="${esc(g.letter)}"${dis}></td>
      <td><input class="g-points" type="number" step="0.01" value="${g.points}"${dis}></td>
      <td><input class="g-min" type="number" step="1" value="${g.min}"${dis}></td>
      <td>${editable ? '<button type="button" class="icon del-grade" aria-label="Remove grade">&times;</button>' : ''}</td>`;
    body.append(tr);
  });
  $('#add-grade').hidden = !editable;
  $('#scale-errors').textContent = editable ? validateScale(scale.grades).join(' ') : '';
}

function renderAll() {
  $('#scale').value = state.scaleId;
  $('#repeat').value = state.repeatPolicy;
  $('#rounding').value = state.rounding;
  renderScaleEditor();
  renderSemesters();
  renderSummary();
  renderPlanner();
}

// Light refresh while typing, so inputs keep focus.
function refreshNumbers() {
  const scale = getScale(state);
  const { replaced } = cumulative(state);
  for (const sem of state.semesters) {
    const node = document.querySelector(`[data-sem="${sem.id}"]`);
    if (!node) continue;
    const g = semesterGPA(scale, sem);
    $('.sem-gpa', node).textContent = g.gpa === null ? 'GPA -' : `GPA ${fmt(g.gpa)} · ${g.credits} cr`;
    for (const c of sem.courses) {
      const tr = node.querySelector(`[data-course="${c.id}"]`);
      if (!tr) continue;
      const d = $('.derived', tr);
      if (d) { const r = courseResult(scale, c); d.textContent = r ? r.letter : ''; }
      tr.classList.toggle('replaced', replaced.includes(c.id));
    }
  }
  renderSummary();
  renderPlanner();
  save();
}

// ---------- events ----------

function findCourse(el) {
  const semId = el.closest('[data-sem]')?.dataset.sem;
  const sem = state.semesters.find((s) => s.id === semId);
  const cid = el.closest('[data-course]')?.dataset.course;
  return { sem, course: sem?.courses.find((c) => c.id === cid) };
}

$('#semesters').addEventListener('input', (e) => {
  const t = e.target;
  const { sem, course } = findCourse(t);
  if (!sem) return;
  if (t.classList.contains('sem-name')) sem.name = t.value;
  else if (course) {
    if (t.classList.contains('name')) course.name = t.value;
    if (t.classList.contains('code')) course.code = t.value;
    if (t.classList.contains('credits')) course.credits = t.value === '' ? '' : Number(t.value);
    if (t.classList.contains('marks')) course.marks = t.value;
    if (t.classList.contains('grade')) course.grade = t.value;
  }
  // a code change can create or remove a repeat, which needs the tags redrawn
  if (t.classList.contains('code')) { refreshNumbers(); return; }
  refreshNumbers();
});

$('#semesters').addEventListener('change', (e) => {
  if (e.target.classList.contains('code')) { renderSemesters(); }
});

$('#semesters').addEventListener('click', (e) => {
  const t = e.target;
  const { sem, course } = findCourse(t);
  if (!sem) return;
  if (t.classList.contains('add-course')) sem.courses.push(newCourse());
  else if (t.classList.contains('del-course') && course) sem.courses = sem.courses.filter((c) => c !== course);
  else if (t.classList.contains('del-sem')) {
    const filled = sem.courses.some((c) => c.name || c.grade || c.marks);
    if (filled && !confirm(`Delete ${sem.name || 'this semester'} and its courses?`)) return;
    state.semesters = state.semesters.filter((s) => s !== sem);
  } else if (t.classList.contains('mode') && course) {
    const scale = getScale(state);
    if (course.mode === 'marks') {
      // keep the derived letter when switching back so nothing is lost
      const r = courseResult(scale, course);
      course.grade = r ? r.letter : course.grade;
      course.mode = 'grade';
    } else course.mode = 'marks';
  } else return;
  save();
  renderAll();
});

$('#add-sem').addEventListener('click', () => {
  state.semesters.push(newSemester(state.semesters.length + 1));
  save();
  renderAll();
  document.querySelector('#semesters .sem:last-child .sem-name')?.focus();
});

$('#scale').addEventListener('change', (e) => { state.scaleId = e.target.value; if (state.scaleId === 'custom') $('#scale-editor').open = true; save(); renderAll(); });
$('#repeat').addEventListener('change', (e) => { state.repeatPolicy = e.target.value; save(); renderAll(); });
$('#rounding').addEventListener('change', (e) => { state.rounding = e.target.value; save(); renderAll(); });

$('#scale-body').addEventListener('input', (e) => {
  if (state.scaleId !== 'custom') return;
  const i = Number(e.target.closest('tr').dataset.index);
  const g = state.customScale.grades[i];
  if (e.target.classList.contains('g-letter')) g.letter = e.target.value.trim();
  if (e.target.classList.contains('g-points')) g.points = Number(e.target.value);
  if (e.target.classList.contains('g-min')) g.min = Number(e.target.value);
  $('#scale-errors').textContent = validateScale(state.customScale.grades).join(' ');
  save();
});
$('#scale-body').addEventListener('change', () => renderAll());
$('#scale-body').addEventListener('click', (e) => {
  if (!e.target.classList.contains('del-grade')) return;
  const i = Number(e.target.closest('tr').dataset.index);
  state.customScale.grades.splice(i, 1);
  save();
  renderAll();
});
$('#add-grade').addEventListener('click', () => {
  state.customScale.grades.push({ letter: 'X', points: 0, min: 0 });
  save();
  renderAll();
});

$('#target').addEventListener('input', (e) => { state.target.cgpa = e.target.value === '' ? '' : Number(e.target.value); renderPlannerOnly(); });
$('#remaining').addEventListener('input', (e) => { state.target.remainingCredits = e.target.value === '' ? '' : Number(e.target.value); renderPlannerOnly(); });
$('#whatif').addEventListener('input', updateWhatIf);

function renderPlannerOnly() {
  const t = document.activeElement;
  renderPlanner();
  t?.focus();
  save();
}

$('#btn-export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `cgpa-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

$('#file-import').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.semesters)) throw new Error('no semesters in file');
    state = normalizeState(data);
    save();
    renderAll();
  } catch (err) {
    alert(`Could not import this file: ${err.message}`);
  }
  e.target.value = '';
});

$('#btn-print').addEventListener('click', () => window.print());

$('#btn-sample').addEventListener('click', () => {
  const hasData = state.semesters.some((s) => s.courses.some((c) => c.name || c.grade || c.marks));
  if (hasData && !confirm('Replace your current data with the sample? Export first if you want to keep it.')) return;
  state = normalizeState(SAMPLE);
  save();
  renderAll();
});

const SAMPLE = {
  scaleId: 'hec', repeatPolicy: 'latest', rounding: 'round', target: { cgpa: 3.5, remainingCredits: 36 },
  semesters: [
    { name: 'Fall 2024', courses: [
      { name: 'Programming Fundamentals', code: 'CS-101', credits: 4, grade: 'A-' },
      { name: 'Calculus and Analytic Geometry', code: 'MA-101', credits: 3, grade: 'C' },
      { name: 'Applied Physics', code: 'PH-101', credits: 3, grade: 'B' },
      { name: 'Functional English', code: 'HU-101', credits: 3, grade: 'A' },
      { name: 'Islamic Studies', code: 'HU-104', credits: 2, grade: 'A-' },
    ] },
    { name: 'Spring 2025', courses: [
      { name: 'Object Oriented Programming', code: 'CS-102', credits: 4, grade: 'B+' },
      { name: 'Discrete Structures', code: 'CS-105', credits: 3, mode: 'marks', marks: 78 },
      { name: 'Linear Algebra', code: 'MA-201', credits: 3, grade: 'B-' },
      { name: 'Communication Skills', code: 'HU-102', credits: 3, grade: 'A-' },
    ] },
    { name: 'Fall 2025', courses: [
      { name: 'Data Structures', code: 'CS-201', credits: 4, grade: 'B+' },
      { name: 'Digital Logic Design', code: 'EE-201', credits: 3, grade: 'A' },
      { name: 'Probability and Statistics', code: 'MA-202', credits: 3, mode: 'marks', marks: 82 },
      { name: 'Calculus and Analytic Geometry (repeat)', code: 'MA-101', credits: 3, grade: 'B+' },
    ] },
    { name: 'Spring 2026', courses: [
      { name: 'Database Systems', code: 'CS-301', credits: 4, grade: 'A' },
      { name: 'Operating Systems', code: 'CS-302', credits: 4, grade: 'B' },
      { name: 'Computer Networks', code: 'CS-303', credits: 3, grade: 'A-' },
      { name: 'Software Engineering', code: 'SE-301', credits: 3, grade: 'B+' },
    ] },
  ],
};

renderAll();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

