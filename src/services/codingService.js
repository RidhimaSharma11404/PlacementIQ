import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { badRequest, notFound } from '../middleware/errors.js';

/**
 * Evaluates a user-submitted JS function inside an isolated child process
 * using node:vm with a strict timeout and stripped environment.
 *
 * NOTE (Production Caveat): For untrusted multi-tenant code execution in
 * production, run submissions inside hardened containers/microVMs (e.g.
 * Docker with seccomp/no-network, Firecracker, gVisor, or Judge0 API).
 */
function runJavaScriptSubmission({ code, fnName, testCases, timeoutMs = 2000 }) {
  const harness = `
    import vm from 'node:vm';
    const payload = JSON.parse(process.argv[1]);
    const deepEq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const context = vm.createContext(Object.create(null), {
      codeGeneration: { strings: false, wasm: false },
    });
    const script = new vm.Script(payload.code + '\\n;typeof ' + payload.fnName + ' === "function" ? ' + payload.fnName + ' : null;', {
      filename: 'submission.js',
    });
    const started = Date.now();
    try {
      const fn = script.runInContext(context, { timeout: payload.timeoutMs });
      if (typeof fn !== 'function') {
        process.stdout.write(JSON.stringify({ status: 'runtime_error', error: 'Function "' + payload.fnName + '" is not defined', results: [], runtimeMs: Date.now() - started }));
        process.exit(0);
      }
      const results = [];
      for (const tc of payload.testCases) {
        const clonedArgs = JSON.parse(JSON.stringify(tc.args));
        try {
          const actual = fn(...clonedArgs);
          const normActual = actual === undefined ? null : JSON.parse(JSON.stringify(actual));
          const passed = deepEq(normActual, tc.expected);
          results.push({ input: tc.args, expected: tc.expected, actual: normActual, passed, error: null });
        } catch (err) {
          results.push({ input: tc.args, expected: tc.expected, actual: null, passed: false, error: String(err?.message || err) });
        }
      }
      const passedCount = results.filter(r => r.passed).length;
      const hasRuntimeErr = results.some(r => r.error);
      const status = passedCount === results.length ? 'accepted' : hasRuntimeErr ? 'runtime_error' : 'wrong_answer';
      process.stdout.write(JSON.stringify({ status, results, runtimeMs: Date.now() - started }));
    } catch (err) {
      const msg = String(err?.message || err);
      const isTimeout = msg.toLowerCase().includes('timed out');
      process.stdout.write(JSON.stringify({
        status: isTimeout ? 'timeout' : 'runtime_error',
        error: msg,
        results: [],
        runtimeMs: Date.now() - started,
      }));
    }
  `;

  return new Promise((resolve) => {
    const startWall = Date.now();
    const arg = JSON.stringify({ code, fnName, testCases, timeoutMs: Math.max(200, timeoutMs - 200) });
    const child = spawn(
      process.execPath,
      ['--max-old-space-size=64', '--input-type=module', '-e', harness, arg],
      {
        env: {},
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    );

    let stdout = '';
    let stderr = '';
    let finished = false;

    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      child.kill('SIGKILL');
      resolve({
        status: 'timeout',
        error: `Execution timed out after ${timeoutMs}ms`,
        results: [],
        runtimeMs: Date.now() - startWall,
      });
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
      if (stdout.length > 200_000) {
        child.kill('SIGKILL');
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    child.on('close', () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try {
        const parsed = JSON.parse(stdout.trim());
        resolve(parsed);
      } catch {
        resolve({
          status: 'runtime_error',
          error: stderr.trim().slice(0, 400) || 'Failed to execute submission',
          results: [],
          runtimeMs: Date.now() - startWall,
        });
      }
    });
  });
}

export class CodingService {
  constructor(db, config) {
    this.db = db;
    this.timeoutMs = config.codeRunTimeoutMs ?? 2000;
  }

  listProblems(userId) {
    const rows = this.db.prepare('SELECT * FROM coding_problems ORDER BY id ASC').all();
    const bestStmt = this.db.prepare(`
      SELECT status, MAX(score_percent) AS best_score, COUNT(*) AS attempts
      FROM coding_submissions
      WHERE user_id = ? AND problem_id = ?
    `);

    return rows.map((r) => {
      const stats = bestStmt.get(userId, r.id);
      const solvedRow = this.db
        .prepare("SELECT 1 FROM coding_submissions WHERE user_id = ? AND problem_id = ? AND status = 'accepted' LIMIT 1")
        .get(userId, r.id);
      return {
        id: r.id,
        slug: r.slug,
        title: r.title,
        difficulty: r.difficulty,
        topic: r.topic,
        description: r.description,
        constraints: JSON.parse(r.constraints_json),
        examples: JSON.parse(r.examples_json),
        fnName: r.fn_name,
        starterCode: r.starter_code,
        testCaseCount: JSON.parse(r.test_cases_json).length,
        solved: Boolean(solvedRow),
        bestScore: Number(stats?.best_score ?? 0),
        attempts: Number(stats?.attempts ?? 0),
      };
    });
  }

  getProblem(userId, problemId) {
    const r = this.db
      .prepare('SELECT * FROM coding_problems WHERE id = ? OR slug = ?')
      .get(problemId, problemId);
    if (!r) throw notFound('Coding problem not found');
    const solvedRow = this.db
      .prepare("SELECT 1 FROM coding_submissions WHERE user_id = ? AND problem_id = ? AND status = 'accepted' LIMIT 1")
      .get(userId, r.id);
    return {
      id: r.id,
      slug: r.slug,
      title: r.title,
      difficulty: r.difficulty,
      topic: r.topic,
      description: r.description,
      constraints: JSON.parse(r.constraints_json),
      examples: JSON.parse(r.examples_json),
      fnName: r.fn_name,
      starterCode: r.starter_code,
      sampleTests: JSON.parse(r.test_cases_json).slice(0, 2),
      testCaseCount: JSON.parse(r.test_cases_json).length,
      solved: Boolean(solvedRow),
    };
  }

  async submit(userId, problemId, { code, language = 'javascript' }) {
    if (language !== 'javascript') {
      throw badRequest('Currently only "javascript" is supported by the local runner');
    }
    if (typeof code !== 'string' || code.trim().length < 5) {
      throw badRequest('Code submission must be non-empty');
    }
    if (code.length > 20_000) {
      throw badRequest('Code submission exceeds 20KB limit');
    }

    const problem = this.db
      .prepare('SELECT * FROM coding_problems WHERE id = ? OR slug = ?')
      .get(problemId, problemId);
    if (!problem) throw notFound('Coding problem not found');

    const testCases = JSON.parse(problem.test_cases_json);
    const evalResult = await runJavaScriptSubmission({
      code,
      fnName: problem.fn_name,
      testCases,
      timeoutMs: this.timeoutMs,
    });

    const totalCount = testCases.length;
    const passedCount = evalResult.results.filter((tc) => tc.passed).length;
    const scorePercent = totalCount > 0 ? Number(((passedCount / totalCount) * 100).toFixed(1)) : 0;

    const id = `sub_${crypto.randomBytes(6).toString('hex')}`;
    const now = Date.now();
    this.db
      .prepare(`
        INSERT INTO coding_submissions (
          id, user_id, problem_id, language, code, status,
          passed_count, total_count, score_percent, runtime_ms, results_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        id,
        userId,
        problem.id,
        language,
        code,
        evalResult.status,
        passedCount,
        totalCount,
        scorePercent,
        evalResult.runtimeMs || 0,
        JSON.stringify(evalResult.results),
        now
      );

    return {
      id,
      problemId: problem.id,
      problemTitle: problem.title,
      status: evalResult.status,
      error: evalResult.error || null,
      passedCount,
      totalCount,
      scorePercent,
      runtimeMs: evalResult.runtimeMs || 0,
      results: evalResult.results,
      createdAt: now,
    };
  }

  listSubmissions(userId, problemId = '') {
    const rows = problemId
      ? this.db
          .prepare(`
            SELECT s.*, p.title AS problem_title
            FROM coding_submissions s
            JOIN coding_problems p ON p.id = s.problem_id
            WHERE s.user_id = ? AND s.problem_id = ?
            ORDER BY s.created_at DESC LIMIT 30
          `)
          .all(userId, problemId)
      : this.db
          .prepare(`
            SELECT s.*, p.title AS problem_title
            FROM coding_submissions s
            JOIN coding_problems p ON p.id = s.problem_id
            WHERE s.user_id = ?
            ORDER BY s.created_at DESC LIMIT 30
          `)
          .all(userId);

    return rows.map((r) => ({
      id: r.id,
      problemId: r.problem_id,
      problemTitle: r.problem_title,
      status: r.status,
      passedCount: r.passed_count,
      totalCount: r.total_count,
      scorePercent: Number(r.score_percent),
      runtimeMs: r.runtime_ms,
      createdAt: r.created_at,
    }));
  }
}
