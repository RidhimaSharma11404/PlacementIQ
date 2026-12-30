import crypto from 'node:crypto';

function classifyBand(score) {
  if (score >= 80) return 'Interview Ready';
  if (score >= 60) return 'Strong Progress';
  if (score >= 40) return 'Building Foundation';
  return 'Early Stage';
}

export class AnalyticsService {
  constructor(db) {
    this.db = db;
  }

  computeReadiness(userId, { persistSnapshot = false } = {}) {
    // 1. Latest Resume / JD match score (weight 25%)
    const latestResume = this.db
      .prepare('SELECT match_score, ats_score, missing_skills_json, created_at FROM resumes WHERE user_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(userId);
    const resumeScore = latestResume ? Number(latestResume.match_score) : 0;

    // 2. Coding score across total curated problems (weight 30%)
    const totalProblems = Number(this.db.prepare('SELECT COUNT(*) AS c FROM coding_problems').get()?.c ?? 1);
    const problemBestRows = this.db
      .prepare('SELECT problem_id, MAX(score_percent) AS best FROM coding_submissions WHERE user_id = ? GROUP BY problem_id')
      .all(userId);
    const sumBest = problemBestRows.reduce((acc, r) => acc + Number(r.best), 0);
    const codingScore = Number(Math.min(100, sumBest / Math.max(1, totalProblems)).toFixed(1));
    const solvedCount = Number(
      this.db
        .prepare("SELECT COUNT(DISTINCT problem_id) AS c FROM coding_submissions WHERE user_id = ? AND status = 'accepted'")
        .get(userId)?.c ?? 0
    );

    // 3. Aptitude average over recent attempts (weight 20%)
    const aptAttempts = this.db
      .prepare("SELECT score_percent, topic_breakdown_json, created_at FROM assessment_attempts WHERE user_id = ? AND category = 'aptitude' ORDER BY created_at DESC LIMIT 5")
      .all(userId);
    const aptitudeScore =
      aptAttempts.length > 0
        ? Number((aptAttempts.reduce((a, r) => a + Number(r.score_percent), 0) / aptAttempts.length).toFixed(1))
        : 0;

    // 4. CS Fundamentals average over recent attempts (weight 15%)
    const csAttempts = this.db
      .prepare("SELECT score_percent, topic_breakdown_json, created_at FROM assessment_attempts WHERE user_id = ? AND category = 'cs' ORDER BY created_at DESC LIMIT 5")
      .all(userId);
    const csScore =
      csAttempts.length > 0
        ? Number((csAttempts.reduce((a, r) => a + Number(r.score_percent), 0) / csAttempts.length).toFixed(1))
        : 0;

    // 5. Practice consistency over trailing 14 days (weight 10%)
    const fourteenDaysAgo = Date.now() - 14 * 24 * 60 * 60 * 1000;
    const totalResumes = Number(this.db.prepare('SELECT COUNT(*) AS c FROM resumes WHERE user_id = ? AND created_at >= ?').get(userId, fourteenDaysAgo)?.c ?? 0);
    const totalAttempts = Number(this.db.prepare('SELECT COUNT(*) AS c FROM assessment_attempts WHERE user_id = ? AND created_at >= ?').get(userId, fourteenDaysAgo)?.c ?? 0);
    const totalSubmissions = Number(this.db.prepare('SELECT COUNT(*) AS c FROM coding_submissions WHERE user_id = ? AND created_at >= ?').get(userId, fourteenDaysAgo)?.c ?? 0);
    const activityCount = totalResumes + totalAttempts + totalSubmissions;
    const consistencyScore = Math.min(100, activityCount * 15);

    const overallScore = Number(
      (
        resumeScore * 0.25 +
        codingScore * 0.30 +
        aptitudeScore * 0.20 +
        csScore * 0.15 +
        consistencyScore * 0.10
      ).toFixed(1)
    );
    const band = classifyBand(overallScore);

    if (persistSnapshot) {
      this.db
        .prepare(`
          INSERT INTO readiness_snapshots (
            id, user_id, overall_score, resume_score, coding_score,
            aptitude_score, cs_score, consistency_score, band, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          `snap_${crypto.randomBytes(5).toString('hex')}`,
          userId,
          overallScore,
          resumeScore,
          codingScore,
          aptitudeScore,
          csScore,
          consistencyScore,
          band,
          Date.now()
        );
    }

    // Aggregate weak topics from assessment attempts
    const topicAgg = {};
    for (const row of [...aptAttempts, ...csAttempts]) {
      for (const item of JSON.parse(row.topic_breakdown_json)) {
        if (!topicAgg[item.topic]) topicAgg[item.topic] = { correct: 0, total: 0 };
        topicAgg[item.topic].correct += item.correct;
        topicAgg[item.topic].total += item.total;
      }
    }
    const topicMastery = Object.entries(topicAgg)
      .map(([topic, s]) => ({
        topic,
        correct: s.correct,
        total: s.total,
        accuracy: Number(((s.correct / s.total) * 100).toFixed(1)),
      }))
      .sort((a, b) => a.accuracy - b.accuracy);

    const nextSteps = [];
    if (!latestResume) nextSteps.push('Upload or paste your resume with a target job description to unlock skill-gap analysis.');
    else {
      const missing = JSON.parse(latestResume.missing_skills_json);
      if (missing.length > 0) nextSteps.push(`Close JD skill gaps: ${missing.slice(0, 4).join(', ')}.`);
    }
    if (solvedCount < totalProblems) nextSteps.push(`Solve more DSA coding problems (${solvedCount}/${totalProblems} accepted so far).`);
    if (aptAttempts.length === 0) nextSteps.push('Take an Aptitude baseline test (Quantitative, Logical, Verbal).');
    if (csAttempts.length === 0) nextSteps.push('Complete a CS Fundamentals assessment (OS, DBMS, CN, OOP, DSA).');
    const weakTopics = topicMastery.filter((t) => t.accuracy < 70);
    if (weakTopics.length > 0) {
      nextSteps.push(`Revise weak topics (<70% accuracy): ${weakTopics.slice(0, 3).map((t) => `${t.topic} (${t.accuracy}%)`).join(', ')}.`);
    }
    if (nextSteps.length === 0) nextSteps.push('Great momentum! Re-run mock assessments with harder filters to maintain peak readiness.');

    const snapshots = this.db
      .prepare('SELECT overall_score, resume_score, coding_score, aptitude_score, cs_score, band, created_at FROM readiness_snapshots WHERE user_id = ? ORDER BY created_at DESC LIMIT 12')
      .all(userId)
      .reverse()
      .map((s) => ({
        overallScore: Number(s.overall_score),
        resumeScore: Number(s.resume_score),
        codingScore: Number(s.coding_score),
        aptitudeScore: Number(s.aptitude_score),
        csScore: Number(s.cs_score),
        band: s.band,
        createdAt: s.created_at,
      }));

    return {
      overallScore,
      band,
      weights: { resume: 25, coding: 30, aptitude: 20, cs: 15, consistency: 10 },
      pillars: {
        resumeScore,
        codingScore,
        aptitudeScore,
        csScore,
        consistencyScore,
      },
      counts: {
        resumesAnalyzed: Number(this.db.prepare('SELECT COUNT(*) AS c FROM resumes WHERE user_id = ?').get(userId)?.c ?? 0),
        codingSolved: solvedCount,
        codingTotal: totalProblems,
        aptitudeAttempts: aptAttempts.length,
        csAttempts: csAttempts.length,
        recentActivity14d: activityCount,
      },
      topicMastery,
      nextSteps,
      trend: snapshots,
    };
  }
}
