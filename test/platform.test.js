import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';
import { createLogger } from '../src/middleware/logger.js';
import { analyzeResumeText } from '../src/services/resumeService.js';

test('analyzeResumeText extracts skills, computes JD gaps, and generates recommendations', () => {
  const resume = `
    Aarav Sharma | aarav@example.com | github.com/aarav | linkedin.com/in/aarav
    Education: B.Tech Computer Science and Engineering, 2027, CGPA 8.7
    Skills: JavaScript, TypeScript, Node.js, React, SQL, PostgreSQL, JWT, REST API, Git, Data Structures, Algorithms
    Experience & Projects:
    - Architected and developed a full-stack placement platform with 15+ REST API endpoints and JWT authentication.
    - Optimized PostgreSQL indexing and built caching strategies, reducing p95 latency by 35% across 1000+ users.
    - Automated unit testing and deployed backend services with centralized logging and rate limiting.
  `;
  const jd = 'Looking for Node.js, React, PostgreSQL, Docker, Kubernetes, Redis, AWS experience.';
  const res = analyzeResumeText(resume, jd);

  assert.ok(res.atsScore >= 70, `expected atsScore >= 70, got ${res.atsScore}`);
  assert.ok(res.matchedSkills.includes('node.js'));
  assert.ok(res.matchedSkills.includes('postgresql'));
  assert.ok(res.missingSkills.includes('docker'));
  assert.ok(res.missingSkills.includes('kubernetes'));
  assert.ok(res.missingSkills.includes('redis'));
  assert.ok(res.recommendations.length >= 1);

  // Short sparse resume should score lower than rich resume
  const sparse = analyzeResumeText('Name: Test. Looking for a software engineering role.', jd);
  assert.ok(sparse.atsScore < res.atsScore);
});

test('Full-stack API flow: JWT auth, refresh, logout revocation, resume, quiz, coding, and readiness', async () => {
  const app = createApp({
    port: 0,
    dbPath: ':memory:',
    jwtSecret: 'test-jwt-secret-123',
    codeRunTimeoutMs: 1200,
    logger: createLogger({ level: 'silent' }),
  });

  const { baseUrl } = await app.start();
  try {
    // 1. Health
    const health = await (await fetch(`${baseUrl}/api/health`)).json();
    assert.equal(health.status, 'ok');

    // 2. Protected route rejects unauthenticated access
    const unauth = await fetch(`${baseUrl}/api/analytics/overview`);
    assert.equal(unauth.status, 401);

    // 3. Register new student
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Priya Verma',
        email: 'priya@example.com',
        password: 'StrongPassword@1',
        targetRole: 'Full-Stack SDE',
      }),
    });
    assert.equal(regRes.status, 201);
    const reg = await regRes.json();
    assert.ok(reg.accessToken && reg.refreshToken);
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${reg.accessToken}`,
    };

    // 4. Refresh token rotates refresh token
    const refreshRes = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: reg.refreshToken }),
    });
    assert.equal(refreshRes.status, 200);
    const refreshed = await refreshRes.json();
    assert.notEqual(refreshed.refreshToken, reg.refreshToken);

    // Reusing old refresh token fails
    const oldRefreshRes = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: reg.refreshToken }),
    });
    assert.equal(oldRefreshRes.status, 401);

    // 5. Analyze resume + JD
    const resumeRes = await fetch(`${baseUrl}/api/resumes/analyze`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        title: 'SDE Resume',
        content: 'Priya priya@example.com B.Tech CS. Skills: JavaScript, Node.js, React, PostgreSQL, REST API, JWT, Git. Built and deployed 18+ APIs serving 1000+ users.',
        jobDescription: 'Require Node.js, React, PostgreSQL, Docker, Redis.',
      }),
    });
    assert.equal(resumeRes.status, 201);
    const resumeData = await resumeRes.json();
    assert.ok(resumeData.resume.missingSkills.includes('docker'));

    // 6. Aptitude questions never leak correctIndex
    const qRes = await fetch(`${baseUrl}/api/assessments/aptitude/questions?limit=3`, { headers: authHeaders });
    assert.equal(qRes.status, 200);
    const qData = await qRes.json();
    assert.equal(qData.items.length, 3);
    assert.equal(qData.items[0].correctIndex, undefined);

    // 7. Submit aptitude & CS attempts
    const aptSub = await fetch(`${baseUrl}/api/assessments/aptitude/submit`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        answers: qData.items.map((q) => ({ questionId: q.id, selectedIndex: 1 })),
        durationSec: 45,
      }),
    });
    assert.equal(aptSub.status, 201);
    const aptResult = await aptSub.json();
    assert.equal(aptResult.attempt.review.length, 3);

    // 8. Coding problem accepted submission
    const codeSub = await fetch(`${baseUrl}/api/coding/problems/prob_two_sum/submit`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        language: 'javascript',
        code: `function twoSum(nums, target) {
          const map = new Map();
          for (let i = 0; i < nums.length; i++) {
            const need = target - nums[i];
            if (map.has(need)) return [map.get(need), i];
            map.set(nums[i], i);
          }
          return [];
        }`,
      }),
    });
    assert.equal(codeSub.status, 201);
    const codeResult = await codeSub.json();
    assert.equal(codeResult.submission.status, 'accepted');
    assert.equal(codeResult.submission.passedCount, 4);

    // 9. Infinite loop triggers timeout protection cleanly
    const timeoutSub = await fetch(`${baseUrl}/api/coding/problems/prob_valid_parens/submit`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        language: 'javascript',
        code: `function isValid(s) { while (true) {} }`,
      }),
    });
    assert.equal(timeoutSub.status, 201);
    const timeoutResult = await timeoutSub.json();
    assert.equal(timeoutResult.submission.status, 'timeout');

    // 10. Readiness overview combines all pillars & snapshots trend
    const overview = await (await fetch(`${baseUrl}/api/analytics/overview`, { headers: authHeaders })).json();
    assert.ok(overview.overallScore > 0);
    assert.equal(overview.counts.resumesAnalyzed, 1);
    assert.equal(overview.counts.codingSolved, 1);
    assert.ok(overview.trend.length >= 3);

    // 11. Logout revokes access token
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ refreshToken: refreshed.refreshToken }),
    });
    assert.equal(logoutRes.status, 200);

    const afterLogout = await fetch(`${baseUrl}/api/auth/me`, { headers: authHeaders });
    assert.equal(afterLogout.status, 401);

    // 12. Static frontend loads
    const ui = await fetch(`${baseUrl}/`);
    assert.equal(ui.status, 200);
    assert.match(await ui.text(), /PlacementIQ/);
  } finally {
    await app.close();
  }
});

test('Auth endpoint enforces strict sliding-window rate limiting', async () => {
  const app = createApp({
    port: 0,
    dbPath: ':memory:',
    authRateLimitMax: 2,
    logger: createLogger({ level: 'silent' }),
  });
  const { baseUrl } = await app.start();
  try {
    const r1 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'a@b.com', password: 'wrong' }),
    });
    const r2 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'a@b.com', password: 'wrong' }),
    });
    const r3 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'a@b.com', password: 'wrong' }),
    });
    assert.equal(r1.status, 401);
    assert.equal(r2.status, 401);
    assert.equal(r3.status, 429);
    assert.ok(r3.headers.get('retry-after'));
  } finally {
    await app.close();
  }
});
