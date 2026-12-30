const TOKEN_KEY = 'pq_access_token';
const REFRESH_KEY = 'pq_refresh_token';

const state = {
  authMode: 'login',
  user: null,
  view: 'overview',
  selectedProblemId: null,
  problems: [],
  activeQuiz: null,
  quizStartedAt: null,
};

const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function toast(msg, kind = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  document.getElementById('toastContainer').appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/api/auth/login' && path !== '/api/auth/refresh') {
    const refreshed = await tryRefresh();
    if (refreshed) return api(path, options);
    clearSession();
  }
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function tryRefresh() {
  const refreshToken = localStorage.getItem(REFRESH_KEY);
  if (!refreshToken) return false;
  try {
    const res = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    localStorage.setItem(TOKEN_KEY, data.accessToken);
    localStorage.setItem(REFRESH_KEY, data.refreshToken);
    return true;
  } catch {
    return false;
  }
}

function saveSession(data) {
  localStorage.setItem(TOKEN_KEY, data.accessToken);
  localStorage.setItem(REFRESH_KEY, data.refreshToken);
  state.user = data.user;
  document.getElementById('sidebarUserName').textContent = data.user.name;
  document.getElementById('sidebarUserRole').textContent = data.user.targetRole || 'SDE';
  document.getElementById('authScreen').classList.add('hidden');
  document.getElementById('appShell').classList.remove('hidden');
}

function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
  state.user = null;
  document.getElementById('appShell').classList.add('hidden');
  document.getElementById('authScreen').classList.remove('hidden');
}

// ----- Auth UI -----
document.querySelectorAll('[data-auth-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.authMode = btn.dataset.authMode;
    document.querySelectorAll('[data-auth-mode]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const isReg = state.authMode === 'register';
    document.getElementById('nameField').classList.toggle('hidden', !isReg);
    document.getElementById('roleField').classList.toggle('hidden', !isReg);
    document.getElementById('authSubmitBtn').textContent = isReg ? 'Create Account' : 'Sign In';
    document.getElementById('authError').classList.add('hidden');
  });
});

document.getElementById('authForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('authError');
  errEl.classList.add('hidden');
  try {
    const email = document.getElementById('authEmail').value.trim();
    const password = document.getElementById('authPassword').value;
    if (state.authMode === 'register') {
      const name = document.getElementById('authName').value.trim();
      const targetRole = document.getElementById('authTargetRole').value.trim();
      const data = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, password, targetRole }),
      });
      saveSession(data);
    } else {
      const data = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      saveSession(data);
    }
    switchView('overview');
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
});

document.getElementById('demoLoginBtn').addEventListener('click', async () => {
  try {
    const data = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'demo@placement.dev', password: 'Demo@1234' }),
    });
    saveSession(data);
    toast('Signed in as Demo Student', 'success');
    switchView('overview');
  } catch (err) {
    toast(err.message, 'error');
  }
});

document.getElementById('logoutBtn').addEventListener('click', async () => {
  try {
    await api('/api/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: localStorage.getItem(REFRESH_KEY) }),
    });
  } catch {
    // ignore
  }
  clearSession();
});

// ----- Navigation -----
document.getElementById('mainNav').addEventListener('click', (e) => {
  const btn = e.target.closest('.nav-item');
  if (!btn) return;
  switchView(btn.dataset.view);
});

async function switchView(view) {
  state.view = view;
  document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${view}`));

  if (view === 'overview') await renderOverview();
  if (view === 'resume') await renderResumeView();
  if (view === 'coding') await renderCodingView();
  if (view === 'assessments') await renderAssessmentsView();
  if (view === 'history') await renderHistoryView();
}

// ----- SVG helpers -----
function readinessGaugeSvg(score) {
  const r = 68;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - Math.min(100, Math.max(0, score)) / 100);
  const color = score >= 80 ? '#22c55e' : score >= 60 ? '#38bdf8' : score >= 40 ? '#f59e0b' : '#ef4444';
  return `
    <svg width="170" height="170" viewBox="0 0 170 170">
      <circle cx="85" cy="85" r="${r}" fill="none" stroke="#1e293b" stroke-width="14" />
      <circle cx="85" cy="85" r="${r}" fill="none" stroke="${color}" stroke-width="14"
        stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
        transform="rotate(-90 85 85)" />
      <text x="85" y="82" text-anchor="middle" fill="#e8eef7" font-size="32" font-weight="800" font-family="ui-monospace, monospace">${score}</text>
      <text x="85" y="106" text-anchor="middle" fill="#8b9bb5" font-size="11">/ 100 READINESS</text>
    </svg>
  `;
}

function trendChartSvg(points) {
  if (!points || points.length < 2) {
    return '<p class="muted">Complete 2+ activities (resume, quiz, or coding) to unlock your readiness trend chart.</p>';
  }
  const w = 520, h = 130, pad = 20;
  const stepX = (w - pad * 2) / (points.length - 1);
  const coords = points.map((p, i) => {
    const x = pad + i * stepX;
    const y = h - pad - (Math.min(100, Math.max(0, p.overallScore)) / 100) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return `
    <svg viewBox="0 0 ${w} ${h}" width="100%" height="130">
      <polyline fill="none" stroke="#6366f1" stroke-width="3" points="${coords.join(' ')}" />
      ${points
        .map((p, i) => {
          const [x, y] = coords[i].split(',');
          return `<circle cx="${x}" cy="${y}" r="4" fill="#38bdf8"><title>${p.overallScore} (${p.band})</title></circle>`;
        })
        .join('')}
    </svg>
  `;
}

// ----- View: Overview -----
async function renderOverview() {
  const el = document.getElementById('view-overview');
  el.innerHTML = '<p class="muted">Loading readiness analytics...</p>';
  const data = await api('/api/analytics/overview');
  const p = data.pillars;

  const bar = (label, val, weight) => {
    const cls = val >= 75 ? 'green' : val >= 45 ? 'amber' : 'red';
    return `
      <div class="pillar-row">
        <div class="pillar-head"><span>${esc(label)} <span class="muted">(${weight}% weight)</span></span><strong class="mono">${val}%</strong></div>
        <div class="progress-track"><div class="progress-fill ${cls}" style="width:${Math.min(100, val)}%"></div></div>
      </div>
    `;
  };

  el.innerHTML = `
    <div class="page-header">
      <div>
        <h2>Placement Readiness Overview</h2>
        <p>Weighted score across Resume/JD match, Coding, Aptitude, CS Fundamentals, and Consistency.</p>
      </div>
      <button class="btn btn-secondary" id="snapBtn">Save Snapshot</button>
    </div>

    <div class="overview-top">
      <div class="card gauge-wrap">
        ${readinessGaugeSvg(data.overallScore)}
        <span class="gauge-band">${esc(data.band)}</span>
        <span class="muted">${data.counts.recentActivity14d} actions in last 14 days</span>
      </div>
      <div class="card">
        <h3>Readiness Pillar Breakdown</h3>
        <div class="pillar-list">
          ${bar('Resume & JD Match', p.resumeScore, 25)}
          ${bar('Coding Assessment', p.codingScore, 30)}
          ${bar('Aptitude Testing', p.aptitudeScore, 20)}
          ${bar('CS Fundamentals', p.csScore, 15)}
          ${bar('Practice Consistency', p.consistencyScore, 10)}
        </div>
      </div>
    </div>

    <div class="grid-3">
      <div class="card">
        <span class="muted">Resumes Analyzed</span>
        <div class="stat-value">${data.counts.resumesAnalyzed}</div>
      </div>
      <div class="card">
        <span class="muted">Coding Problems Solved</span>
        <div class="stat-value">${data.counts.codingSolved} / ${data.counts.codingTotal}</div>
      </div>
      <div class="card">
        <span class="muted">Quiz Attempts</span>
        <div class="stat-value">${data.counts.aptitudeAttempts + data.counts.csAttempts}</div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <h3>Personalized Study Plan</h3>
        <ul class="next-steps">
          ${data.nextSteps.map((s) => `<li>${esc(s)}</li>`).join('')}
        </ul>
      </div>
      <div class="card">
        <h3>Readiness Trend</h3>
        ${trendChartSvg(data.trend)}
      </div>
    </div>

    ${
      data.topicMastery.length > 0
        ? `<div class="card">
            <h3>Topic Mastery (Weakest First)</h3>
            <div class="pillar-list">
              ${data.topicMastery
                .map((t) => {
                  const cls = t.accuracy >= 75 ? 'green' : t.accuracy >= 50 ? 'amber' : 'red';
                  return `<div class="pillar-row">
                    <div class="pillar-head"><span>${esc(t.topic)}</span><strong class="mono">${t.correct}/${t.total} (${t.accuracy}%)</strong></div>
                    <div class="progress-track"><div class="progress-fill ${cls}" style="width:${t.accuracy}%"></div></div>
                  </div>`;
                })
                .join('')}
            </div>
          </div>`
        : ''
    }
  `;

  document.getElementById('snapBtn').addEventListener('click', async () => {
    await api('/api/analytics/snapshot', { method: 'POST', body: '{}' });
    toast('Readiness snapshot saved', 'success');
    renderOverview();
  });
}

// ----- View: Resume Analyzer -----
const SAMPLE_RESUME = `Aarav Sharma | aarav@example.com | github.com/aarav | linkedin.com/in/aarav
EDUCATION
B.Tech in Computer Science & Engineering, 2027 | CGPA: 8.6

SKILLS
JavaScript, TypeScript, Node.js, Express, React, Python, SQL, PostgreSQL, Redis, Docker, Git, REST API, JWT, Data Structures, Algorithms, Operating Systems, DBMS

EXPERIENCE & PROJECTS
Placement Intelligence Platform
- Architected and developed a full-stack platform with 15+ REST API endpoints, JWT auth, centralized logging, and rate limiting.
- Built PostgreSQL-backed analytics engine tracking 500+ student attempts and reducing query latency by 42%.
- Engineered automated resume-to-JD matching scoring with skill gap recommendations and unit testing.`;

const SAMPLE_JD = `Software Development Engineer Intern
Requirements:
- Strong proficiency in JavaScript, Node.js, React, SQL, and PostgreSQL
- Experience designing REST APIs, JWT authentication, and caching with Redis
- Solid CS fundamentals: Data Structures, Algorithms, Operating Systems, DBMS, Computer Networks
- Familiarity with Docker, Kubernetes, AWS, CI/CD, and System Design`;

async function renderResumeView() {
  const el = document.getElementById('view-resume');
  const history = await api('/api/resumes');
  const latest = history.items[0] || null;

  el.innerHTML = `
    <div class="page-header">
      <div>
        <h2>Resume Analyzer &amp; JD Matching</h2>
        <p>Upload a <code>.txt</code>/<code>.md</code> resume or paste text alongside a target job description.</p>
      </div>
      <button class="btn btn-secondary" id="loadSampleResumeBtn">Load Sample SDE Resume + JD</button>
    </div>

    <div class="grid-2">
      <div class="card">
        <h3>Submit Resume for Analysis</h3>
        <form id="resumeForm" style="display:flex;flex-direction:column;gap:12px;">
          <div class="form-row">
            <label for="resTitle">Analysis Title</label>
            <input id="resTitle" class="input" placeholder="e.g. Backend SDE Intern Resume" value="SDE Intern Resume v1" />
          </div>
          <div class="form-row">
            <label for="resFile">Upload Text / Markdown Resume (optional)</label>
            <input id="resFile" type="file" accept=".txt,.md" class="input" />
          </div>
          <div class="form-row">
            <label for="resContent">Resume Content</label>
            <textarea id="resContent" rows="8" placeholder="Paste your resume text here..." required></textarea>
          </div>
          <div class="form-row">
            <label for="resJd">Target Job Description (optional)</label>
            <textarea id="resJd" rows="5" placeholder="Paste the job description to compute skill match & gaps..."></textarea>
          </div>
          <button type="submit" class="btn btn-primary">Analyze Resume</button>
        </form>
      </div>

      <div class="card" id="resumeResultCard">
        ${
          latest
            ? renderResumeResultHtml(latest)
            : '<p class="muted">Run an analysis to view your ATS score, JD match percentage, skill gaps, and actionable recommendations.</p>'
        }
      </div>
    </div>

    ${
      history.items.length > 0
        ? `<div class="card">
            <h3>Saved Analyses</h3>
            <div class="table-wrap">
              <table>
                <thead><tr><th>Title</th><th>ATS Score</th><th>JD Match</th><th>Matched</th><th>Missing</th><th>Date</th></tr></thead>
                <tbody>
                  ${history.items
                    .map(
                      (r) => `<tr>
                        <td>${esc(r.title)}</td>
                        <td class="mono">${r.atsScore}%</td>
                        <td class="mono"><strong>${r.matchScore}%</strong></td>
                        <td class="mono">${r.matchedSkills.length}</td>
                        <td class="mono">${r.missingSkills.length}</td>
                        <td class="muted">${new Date(r.createdAt).toLocaleDateString()}</td>
                      </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>`
        : ''
    }
  `;

  document.getElementById('loadSampleResumeBtn').addEventListener('click', () => {
    document.getElementById('resContent').value = SAMPLE_RESUME;
    document.getElementById('resJd').value = SAMPLE_JD;
  });

  document.getElementById('resFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    document.getElementById('resContent').value = await file.text();
    document.getElementById('resTitle').value = file.name.replace(/\.(txt|md)$/i, '');
  });

  document.getElementById('resumeForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const { resume } = await api('/api/resumes/analyze', {
        method: 'POST',
        body: JSON.stringify({
          title: document.getElementById('resTitle').value,
          content: document.getElementById('resContent').value,
          jobDescription: document.getElementById('resJd').value,
        }),
      });
      toast('Resume analyzed successfully', 'success');
      renderResumeView();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

function renderResumeResultHtml(r) {
  return `
    <h3>Latest Result: ${esc(r.title)}</h3>
    <div class="grid-2" style="margin-bottom:14px;">
      <div>
        <span class="muted">ATS Quality Score</span>
        <div class="stat-value">${r.atsScore}/100</div>
      </div>
      <div>
        <span class="muted">JD Match Score</span>
        <div class="stat-value">${r.matchScore}/100</div>
      </div>
    </div>
    ${
      r.matchedSkills.length
        ? `<div style="margin-bottom:12px;">
            <strong style="font-size:12px;">Matched Skills (${r.matchedSkills.length})</strong>
            <div class="chip-list" style="margin-top:6px;">${r.matchedSkills.map((s) => `<span class="chip good">${esc(s)}</span>`).join('')}</div>
          </div>`
        : ''
    }
    ${
      r.missingSkills.length
        ? `<div style="margin-bottom:12px;">
            <strong style="font-size:12px;">Missing JD Skills (${r.missingSkills.length})</strong>
            <div class="chip-list" style="margin-top:6px;">${r.missingSkills.map((s) => `<span class="chip miss">${esc(s)}</span>`).join('')}</div>
          </div>`
        : ''
    }
    ${
      r.extractedSkills.length && !r.matchedSkills.length
        ? `<div style="margin-bottom:12px;">
            <strong style="font-size:12px;">Detected Skills (${r.extractedSkills.length})</strong>
            <div class="chip-list" style="margin-top:6px;">${r.extractedSkills.map((s) => `<span class="chip">${esc(s)}</span>`).join('')}</div>
          </div>`
        : ''
    }
    ${
      r.recommendations.length
        ? `<div>
            <strong style="font-size:12px;">Recommendations</strong>
            <ul class="next-steps" style="margin-top:6px;">${r.recommendations.map((rec) => `<li>${esc(rec)}</li>`).join('')}</ul>
          </div>`
        : ''
    }
  `;
}

// ----- View: Coding Assessment -----
async function renderCodingView() {
  const el = document.getElementById('view-coding');
  const { items } = await api('/api/coding/problems');
  state.problems = items;
  if (!state.selectedProblemId && items.length > 0) state.selectedProblemId = items[0].id;
  const active = items.find((p) => p.id === state.selectedProblemId) || items[0];

  el.innerHTML = `
    <div class="page-header">
      <div>
        <h2>Coding Assessment</h2>
        <p>Write JavaScript solutions and evaluate them against test cases in an isolated child-process runner.</p>
      </div>
    </div>

    <div class="coding-layout">
      <div class="problem-list">
        ${items
          .map(
            (p) => `
              <button class="problem-item ${p.id === active?.id ? 'active' : ''}" data-problem-id="${esc(p.id)}">
                <div class="problem-item-head">
                  <span>${esc(p.title)}</span>
                  ${p.solved ? '<span class="badge accepted">Solved</span>' : `<span class="badge ${esc(p.difficulty)}">${esc(p.difficulty)}</span>`}
                </div>
                <span class="muted" style="font-size:11.5px;">${esc(p.topic)} &middot; ${p.testCaseCount} tests</span>
              </button>
            `
          )
          .join('')}
      </div>

      <div class="card" id="problemWorkspace">
        ${
          active
            ? `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                <h3 style="margin:0;font-size:18px;">${esc(active.title)}</h3>
                <span class="badge ${esc(active.difficulty)}">${esc(active.difficulty)}</span>
              </div>
              <p>${esc(active.description)}</p>
              <div class="grid-2" style="margin-bottom:14px;">
                ${active.examples
                  .map(
                    (ex) => `<div class="tc-item"><div><strong>Input:</strong> ${esc(ex.input)}</div><div><strong>Output:</strong> ${esc(ex.output)}</div></div>`
                  )
                  .join('')}
              </div>
              <div class="form-row">
                <label for="codeEditor">JavaScript Solution (<code>${esc(active.fnName)}</code>)</label>
                <textarea id="codeEditor" class="code-editor">${esc(active.starterCode)}</textarea>
              </div>
              <div style="margin-top:12px;display:flex;gap:10px;align-items:center;">
                <button class="btn btn-primary" id="runCodeBtn">Run &amp; Submit Tests</button>
                <span class="muted" style="font-size:12px;">Timeout: 2s &middot; Isolated child process</span>
              </div>
              <div id="codeResults" style="margin-top:14px;"></div>
            `
            : '<p class="muted">No problems loaded.</p>'
        }
      </div>
    </div>
  `;

  el.querySelectorAll('[data-problem-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedProblemId = btn.dataset.problemId;
      renderCodingView();
    });
  });

  const runBtn = document.getElementById('runCodeBtn');
  if (runBtn && active) {
    runBtn.addEventListener('click', async () => {
      runBtn.disabled = true;
      runBtn.textContent = 'Running...';
      try {
        const { submission } = await api(`/api/coding/problems/${encodeURIComponent(active.id)}/submit`, {
          method: 'POST',
          body: JSON.stringify({ code: document.getElementById('codeEditor').value, language: 'javascript' }),
        });
        toast(
          submission.status === 'accepted'
            ? `Accepted! ${submission.passedCount}/${submission.totalCount} tests passed`
            : `${submission.status}: ${submission.passedCount}/${submission.totalCount} passed`,
          submission.status === 'accepted' ? 'success' : 'error'
        );
        document.getElementById('codeResults').innerHTML = `
          <div style="display:flex;align-items:center;gap:10px;">
            <span class="badge ${esc(submission.status)}">${esc(submission.status.replace('_', ' '))}</span>
            <strong class="mono">${submission.passedCount} / ${submission.totalCount} passed</strong>
            <span class="muted mono">${submission.runtimeMs}ms</span>
          </div>
          ${submission.error ? `<div class="alert-error" style="margin-top:8px;">${esc(submission.error)}</div>` : ''}
          <div class="tc-list">
            ${submission.results
              .map(
                (r, idx) => `
                  <div class="tc-item ${r.passed ? 'pass' : 'fail'}">
                    <div><strong>Test #${idx + 1}:</strong> ${r.passed ? 'PASSED' : 'FAILED'}</div>
                    <div>Input: ${esc(JSON.stringify(r.input))}</div>
                    <div>Expected: ${esc(JSON.stringify(r.expected))} | Got: ${esc(JSON.stringify(r.actual))}</div>
                    ${r.error ? `<div style="color:#fca5a5;">Error: ${esc(r.error)}</div>` : ''}
                  </div>
                `
              )
              .join('')}
          </div>
        `;
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        runBtn.disabled = false;
        runBtn.textContent = 'Run & Submit Tests';
      }
    });
  }
}

// ----- View: Aptitude & CS Tests -----
async function renderAssessmentsView() {
  const el = document.getElementById('view-assessments');
  if (state.activeQuiz) {
    renderQuizRunner(el, state.activeQuiz);
    return;
  }

  const [aptTopics, csTopics] = await Promise.all([
    api('/api/assessments/aptitude/topics'),
    api('/api/assessments/cs/topics'),
  ]);

  el.innerHTML = `
    <div class="page-header">
      <div>
        <h2>Aptitude &amp; CS Fundamentals Tests</h2>
        <p>Start a timed assessment to benchmark your accuracy and pinpoint weak topics.</p>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <h3>Aptitude Assessment</h3>
        <p class="muted">Quantitative, Logical Reasoning, and Verbal Ability questions.</p>
        <div class="form-row" style="margin-bottom:12px;">
          <label for="aptTopic">Topic Filter</label>
          <select id="aptTopic" class="input">
            <option value="">All Aptitude Topics</option>
            ${aptTopics.topics.map((t) => `<option value="${esc(t.topic)}">${esc(t.topic)} (${t.count})</option>`).join('')}
          </select>
        </div>
        <button class="btn btn-primary" data-start-cat="aptitude">Start Aptitude Test</button>
      </div>

      <div class="card">
        <h3>CS Fundamentals Assessment</h3>
        <p class="muted">Operating Systems, DBMS, Computer Networks, Data Structures, and OOP.</p>
        <div class="form-row" style="margin-bottom:12px;">
          <label for="csTopic">Topic Filter</label>
          <select id="csTopic" class="input">
            <option value="">All CS Topics</option>
            ${csTopics.topics.map((t) => `<option value="${esc(t.topic)}">${esc(t.topic)} (${t.count})</option>`).join('')}
          </select>
        </div>
        <button class="btn btn-primary" data-start-cat="cs">Start CS Test</button>
      </div>
    </div>
  `;

  el.querySelectorAll('[data-start-cat]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const cat = btn.dataset.startCat;
      const topic = document.getElementById(cat === 'aptitude' ? 'aptTopic' : 'csTopic').value;
      const qs = new URLSearchParams({ limit: '8' });
      if (topic) qs.set('topic', topic);
      const data = await api(`/api/assessments/${cat}/questions?${qs}`);
      state.activeQuiz = { category: cat, topic, questions: data.items, review: null };
      state.quizStartedAt = Date.now();
      renderAssessmentsView();
    });
  });
}

function renderQuizRunner(el, quiz) {
  el.innerHTML = `
    <div class="page-header">
      <div>
        <h2>${quiz.category === 'cs' ? 'CS Fundamentals' : 'Aptitude'} Quiz</h2>
        <p>${quiz.questions.length} question(s) ${quiz.topic ? `· ${esc(quiz.topic)}` : ''}</p>
      </div>
      <button class="btn btn-secondary" id="exitQuizBtn">Back to Assessments</button>
    </div>

    ${
      quiz.review
        ? `<div class="card">
            <h3>Score: ${quiz.review.correctCount} / ${quiz.review.totalQuestions} (${quiz.review.scorePercent}%)</h3>
            <div class="chip-list">
              ${quiz.review.topicBreakdown
                .map((t) => `<span class="chip ${t.accuracy >= 70 ? 'good' : 'miss'}">${esc(t.topic)}: ${t.accuracy}%</span>`)
                .join('')}
            </div>
          </div>`
        : ''
    }

    <form id="quizForm" style="display:flex;flex-direction:column;gap:14px;">
      ${quiz.questions
        .map((q, idx) => {
          const rev = quiz.review?.review?.find((r) => r.questionId === q.id);
          return `
            <div class="quiz-question">
              <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:6px;">
                <strong>Q${idx + 1}. ${esc(q.prompt)}</strong>
                <span class="badge ${esc(q.difficulty)}">${esc(q.topic)}</span>
              </div>
              <div class="quiz-options">
                ${q.options
                  .map((opt, oi) => {
                    let cls = '';
                    if (rev) {
                      if (oi === rev.correctIndex) cls = 'correct';
                      else if (oi === rev.selectedIndex && !rev.isCorrect) cls = 'wrong';
                    }
                    return `<label class="option-label ${cls}">
                      <input type="radio" name="q_${esc(q.id)}" value="${oi}" ${rev ? 'disabled' : ''} ${rev?.selectedIndex === oi ? 'checked' : ''} />
                      <span>${esc(opt)}</span>
                    </label>`;
                  })
                  .join('')}
              </div>
              ${rev ? `<div class="explanation"><strong>Explanation:</strong> ${esc(rev.explanation)}</div>` : ''}
            </div>
          `;
        })
        .join('')}
      ${!quiz.review ? `<div><button type="submit" class="btn btn-primary">Submit Assessment</button></div>` : ''}
    </form>
  `;

  document.getElementById('exitQuizBtn').addEventListener('click', () => {
    state.activeQuiz = null;
    renderAssessmentsView();
  });

  const form = document.getElementById('quizForm');
  if (!quiz.review && form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const answers = quiz.questions.map((q) => {
        const checked = form.querySelector(`input[name="q_${q.id}"]:checked`);
        return { questionId: q.id, selectedIndex: checked ? Number(checked.value) : -1 };
      });
      const durationSec = Math.round((Date.now() - state.quizStartedAt) / 1000);
      const { attempt } = await api(`/api/assessments/${quiz.category}/submit`, {
        method: 'POST',
        body: JSON.stringify({ topicFilter: quiz.topic || null, answers, durationSec }),
      });
      state.activeQuiz.review = attempt;
      toast(`Scored ${attempt.scorePercent}%`, attempt.scorePercent >= 70 ? 'success' : 'info');
      renderAssessmentsView();
    });
  }
}

// ----- View: History -----
async function renderHistoryView() {
  const el = document.getElementById('view-history');
  const [attempts, submissions] = await Promise.all([
    api('/api/assessments/attempts'),
    api('/api/coding/submissions'),
  ]);

  el.innerHTML = `
    <div class="page-header">
      <div>
        <h2>Attempt History</h2>
        <p>Complete log of your coding submissions and aptitude/CS assessments.</p>
      </div>
    </div>

    <div class="card">
      <h3>Assessment Attempts</h3>
      ${
        attempts.items.length
          ? `<div class="table-wrap"><table>
              <thead><tr><th>Category</th><th>Topic Filter</th><th>Score</th><th>Duration</th><th>Date</th></tr></thead>
              <tbody>
                ${attempts.items
                  .map(
                    (a) => `<tr>
                      <td><span class="badge medium">${esc(a.category)}</span></td>
                      <td>${esc(a.topicFilter || 'All')}</td>
                      <td class="mono">${a.correctCount}/${a.totalQuestions} (${a.scorePercent}%)</td>
                      <td class="mono">${a.durationSec}s</td>
                      <td class="muted">${new Date(a.createdAt).toLocaleString()}</td>
                    </tr>`
                  )
                  .join('')}
              </tbody>
            </table></div>`
          : '<p class="muted">No assessment attempts yet.</p>'
      }
    </div>

    <div class="card">
      <h3>Coding Submissions</h3>
      ${
        submissions.items.length
          ? `<div class="table-wrap"><table>
              <thead><tr><th>Problem</th><th>Status</th><th>Tests Passed</th><th>Runtime</th><th>Date</th></tr></thead>
              <tbody>
                ${submissions.items
                  .map(
                    (s) => `<tr>
                      <td>${esc(s.problemTitle)}</td>
                      <td><span class="badge ${esc(s.status)}">${esc(s.status.replace('_', ' '))}</span></td>
                      <td class="mono">${s.passedCount}/${s.totalCount}</td>
                      <td class="mono">${s.runtimeMs}ms</td>
                      <td class="muted">${new Date(s.createdAt).toLocaleString()}</td>
                    </tr>`
                  )
                  .join('')}
              </tbody>
            </table></div>`
          : '<p class="muted">No coding submissions yet.</p>'
      }
    </div>
  `;
}

// ----- Boot -----
(async () => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    try {
      const { user } = await api('/api/auth/me');
      state.user = user;
      document.getElementById('sidebarUserName').textContent = user.name;
      document.getElementById('sidebarUserRole').textContent = user.targetRole || 'SDE';
      document.getElementById('authScreen').classList.add('hidden');
      document.getElementById('appShell').classList.remove('hidden');
      await switchView('overview');
      return;
    } catch {
      clearSession();
    }
  }
})();
