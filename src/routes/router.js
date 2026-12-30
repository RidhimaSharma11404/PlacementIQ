import { AppError, notFound } from '../middleware/errors.js';
import { sendJson, readJsonBody, getClientIp } from '../middleware/httpUtils.js';

function setRateHeaders(res, v) {
  res.setHeader('X-RateLimit-Limit', String(v.limit));
  res.setHeader('X-RateLimit-Remaining', String(v.remaining));
  res.setHeader('X-RateLimit-Reset', String(v.resetAt));
  if (!v.allowed) res.setHeader('Retry-After', String(v.retryAfterSec));
}

export function createApiHandler({ services, limiters, config }) {
  const { auth, resumes, assessments, coding, analytics } = services;

  return async function handleApi(req, res, url) {
    const { pathname, searchParams } = url;
    const method = req.method || 'GET';
    const ip = getClientIp(req);

    // Health check (unauthenticated, exempt from strict auth limiter)
    if (method === 'GET' && pathname === '/api/health') {
      sendJson(res, 200, {
        status: 'ok',
        service: 'placement-intelligence-platform',
        uptimeSec: Math.round(process.uptime()),
        db: config.dbPath === ':memory:' ? 'memory' : 'sqlite-wal',
        timestamp: new Date().toISOString(),
      });
      return;
    }

    // Apply sliding-window rate limits
    const limiter = pathname.startsWith('/api/auth/') ? limiters.auth : limiters.api;
    const verdict = limiter.check(ip);
    setRateHeaders(res, verdict);
    if (!verdict.allowed) {
      throw new AppError(429, 'Too many requests. Please slow down and try again.');
    }

    // ----- Auth Routes -----
    if (method === 'POST' && pathname === '/api/auth/register') {
      const body = await readJsonBody(req, config.maxBodyBytes);
      const result = auth.register(body);
      sendJson(res, 201, result);
      return;
    }

    if (method === 'POST' && pathname === '/api/auth/login') {
      const body = await readJsonBody(req, config.maxBodyBytes);
      const result = auth.login(body);
      sendJson(res, 200, result);
      return;
    }

    if (method === 'POST' && pathname === '/api/auth/refresh') {
      const body = await readJsonBody(req, config.maxBodyBytes);
      const result = auth.refresh(body?.refreshToken);
      sendJson(res, 200, result);
      return;
    }

    // All routes below require a valid Bearer JWT access token
    const session = auth.authenticateRequest(req);
    const userId = session.user.id;

    if (method === 'POST' && pathname === '/api/auth/logout') {
      const body = await readJsonBody(req, config.maxBodyBytes);
      auth.logout(session.token, body?.refreshToken || null);
      sendJson(res, 200, { loggedOut: true });
      return;
    }

    if (method === 'GET' && pathname === '/api/auth/me') {
      sendJson(res, 200, { user: session.user });
      return;
    }

    if (method === 'PATCH' && pathname === '/api/auth/me') {
      const body = await readJsonBody(req, config.maxBodyBytes);
      const user = auth.updateProfile(userId, body);
      sendJson(res, 200, { user });
      return;
    }

    // ----- Resume & JD Matching Routes -----
    if (method === 'POST' && pathname === '/api/resumes/analyze') {
      const body = await readJsonBody(req, config.maxBodyBytes);
      const resume = resumes.analyzeAndSave(userId, body);
      analytics.computeReadiness(userId, { persistSnapshot: true });
      sendJson(res, 201, { resume });
      return;
    }

    if (method === 'GET' && pathname === '/api/resumes') {
      sendJson(res, 200, { items: resumes.listByUser(userId) });
      return;
    }

    const resumeMatch = pathname.match(/^\/api\/resumes\/([a-zA-Z0-9_-]+)$/);
    if (resumeMatch) {
      const [, resumeId] = resumeMatch;
      if (method === 'GET') {
        sendJson(res, 200, { resume: resumes.getById(userId, resumeId) });
        return;
      }
      if (method === 'DELETE') {
        sendJson(res, 200, resumes.delete(userId, resumeId));
        return;
      }
    }

    // ----- Assessment Routes (Aptitude & CS Fundamentals) -----
    if (method === 'GET' && pathname === '/api/assessments/attempts') {
      const category = searchParams.get('category') || '';
      sendJson(res, 200, { items: assessments.listAttempts(userId, category) });
      return;
    }

    const assessTopicsMatch = pathname.match(/^\/api\/assessments\/(aptitude|cs)\/topics$/);
    if (method === 'GET' && assessTopicsMatch) {
      sendJson(res, 200, { category: assessTopicsMatch[1], topics: assessments.getTopics(assessTopicsMatch[1]) });
      return;
    }

    const assessQMatch = pathname.match(/^\/api\/assessments\/(aptitude|cs)\/questions$/);
    if (method === 'GET' && assessQMatch) {
      const items = assessments.getQuestions({
        category: assessQMatch[1],
        topic: searchParams.get('topic') || '',
        difficulty: searchParams.get('difficulty') || '',
        limit: Number(searchParams.get('limit') || 8),
      });
      sendJson(res, 200, { category: assessQMatch[1], items });
      return;
    }

    const assessSubmitMatch = pathname.match(/^\/api\/assessments\/(aptitude|cs)\/submit$/);
    if (method === 'POST' && assessSubmitMatch) {
      const body = await readJsonBody(req, config.maxBodyBytes);
      const result = assessments.submitAttempt(userId, {
        category: assessSubmitMatch[1],
        topicFilter: body?.topicFilter || null,
        answers: body?.answers,
        durationSec: body?.durationSec || 0,
      });
      analytics.computeReadiness(userId, { persistSnapshot: true });
      sendJson(res, 201, { attempt: result });
      return;
    }

    // ----- Coding Assessment Routes -----
    if (method === 'GET' && pathname === '/api/coding/problems') {
      sendJson(res, 200, { items: coding.listProblems(userId) });
      return;
    }

    if (method === 'GET' && pathname === '/api/coding/submissions') {
      const problemId = searchParams.get('problemId') || '';
      sendJson(res, 200, { items: coding.listSubmissions(userId, problemId) });
      return;
    }

    const codingDetailMatch = pathname.match(/^\/api\/coding\/problems\/([a-zA-Z0-9_-]+)$/);
    if (method === 'GET' && codingDetailMatch) {
      sendJson(res, 200, { problem: coding.getProblem(userId, codingDetailMatch[1]) });
      return;
    }

    const codingSubmitMatch = pathname.match(/^\/api\/coding\/problems\/([a-zA-Z0-9_-]+)\/submit$/);
    if (method === 'POST' && codingSubmitMatch) {
      const body = await readJsonBody(req, config.maxBodyBytes);
      const submission = await coding.submit(userId, codingSubmitMatch[1], body);
      analytics.computeReadiness(userId, { persistSnapshot: true });
      sendJson(res, 201, { submission });
      return;
    }

    // ----- Analytics & Readiness Predictor Routes -----
    if (method === 'GET' && pathname === '/api/analytics/overview') {
      sendJson(res, 200, analytics.computeReadiness(userId, { persistSnapshot: false }));
      return;
    }

    if (method === 'POST' && pathname === '/api/analytics/snapshot') {
      sendJson(res, 201, analytics.computeReadiness(userId, { persistSnapshot: true }));
      return;
    }

    throw notFound(`Route not found: ${method} ${pathname}`);
  };
}
