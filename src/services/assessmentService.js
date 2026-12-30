import crypto from 'node:crypto';
import { badRequest } from '../middleware/errors.js';

export class AssessmentService {
  constructor(db) {
    this.db = db;
  }

  getTopics(category) {
    if (!['aptitude', 'cs'].includes(category)) {
      throw badRequest('Category must be "aptitude" or "cs"');
    }
    return this.db
      .prepare('SELECT topic, COUNT(*) AS count FROM questions WHERE category = ? GROUP BY topic ORDER BY topic ASC')
      .all(category)
      .map((r) => ({ topic: r.topic, count: Number(r.count) }));
  }

  getQuestions({ category, topic = '', difficulty = '', limit = 10 }) {
    if (!['aptitude', 'cs'].includes(category)) {
      throw badRequest('Category must be "aptitude" or "cs"');
    }
    const conds = ['category = ?'];
    const params = [category];
    if (topic) {
      conds.push('topic = ?');
      params.push(topic);
    }
    if (['easy', 'medium', 'hard'].includes(difficulty)) {
      conds.push('difficulty = ?');
      params.push(difficulty);
    }
    const safeLimit = Math.min(30, Math.max(1, Number(limit) || 10));
    const rows = this.db
      .prepare(`SELECT id, category, topic, difficulty, prompt, options_json FROM questions WHERE ${conds.join(' AND ')} ORDER BY RANDOM() LIMIT ?`)
      .all(...params, safeLimit);

    // Never leak correct_index to the client before submission
    return rows.map((r) => ({
      id: r.id,
      category: r.category,
      topic: r.topic,
      difficulty: r.difficulty,
      prompt: r.prompt,
      options: JSON.parse(r.options_json),
    }));
  }

  submitAttempt(userId, { category, topicFilter = null, answers, durationSec = 0 }) {
    if (!['aptitude', 'cs'].includes(category)) {
      throw badRequest('Category must be "aptitude" or "cs"');
    }
    if (!Array.isArray(answers) || answers.length === 0) {
      throw badRequest('answers must be a non-empty array of { questionId, selectedIndex }');
    }

    const getQ = this.db.prepare('SELECT * FROM questions WHERE id = ? AND category = ?');
    let correctCount = 0;
    const detailed = [];
    const topicTotals = {};

    for (const item of answers) {
      const q = getQ.get(item?.questionId, category);
      if (!q) continue;
      const selected = Number.isInteger(item.selectedIndex) ? item.selectedIndex : -1;
      const isCorrect = selected === q.correct_index;
      if (isCorrect) correctCount += 1;

      if (!topicTotals[q.topic]) topicTotals[q.topic] = { total: 0, correct: 0 };
      topicTotals[q.topic].total += 1;
      if (isCorrect) topicTotals[q.topic].correct += 1;

      detailed.push({
        questionId: q.id,
        topic: q.topic,
        prompt: q.prompt,
        options: JSON.parse(q.options_json),
        selectedIndex: selected,
        correctIndex: q.correct_index,
        isCorrect,
        explanation: q.explanation,
      });
    }

    if (detailed.length === 0) {
      throw badRequest('No valid questions matched the submitted answers');
    }

    const totalQuestions = detailed.length;
    const scorePercent = Number(((correctCount / totalQuestions) * 100).toFixed(1));
    const topicBreakdown = Object.entries(topicTotals).map(([topic, stat]) => ({
      topic,
      correct: stat.correct,
      total: stat.total,
      accuracy: Number(((stat.correct / stat.total) * 100).toFixed(1)),
    }));

    const id = `att_${crypto.randomBytes(6).toString('hex')}`;
    const now = Date.now();
    this.db
      .prepare(`
        INSERT INTO assessment_attempts (
          id, user_id, category, topic_filter, total_questions, correct_count,
          score_percent, duration_sec, answers_json, topic_breakdown_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        id,
        userId,
        category,
        topicFilter || null,
        totalQuestions,
        correctCount,
        scorePercent,
        Math.max(0, Math.round(Number(durationSec) || 0)),
        JSON.stringify(detailed),
        JSON.stringify(topicBreakdown),
        now
      );

    return {
      id,
      category,
      topicFilter,
      totalQuestions,
      correctCount,
      scorePercent,
      durationSec: Math.max(0, Math.round(Number(durationSec) || 0)),
      topicBreakdown,
      review: detailed,
      createdAt: now,
    };
  }

  listAttempts(userId, category = '') {
    const rows =
      category && ['aptitude', 'cs'].includes(category)
        ? this.db
            .prepare('SELECT * FROM assessment_attempts WHERE user_id = ? AND category = ? ORDER BY created_at DESC LIMIT 40')
            .all(userId, category)
        : this.db
            .prepare('SELECT * FROM assessment_attempts WHERE user_id = ? ORDER BY created_at DESC LIMIT 40')
            .all(userId);

    return rows.map((r) => ({
      id: r.id,
      category: r.category,
      topicFilter: r.topic_filter,
      totalQuestions: r.total_questions,
      correctCount: r.correct_count,
      scorePercent: Number(r.score_percent),
      durationSec: r.duration_sec,
      topicBreakdown: JSON.parse(r.topic_breakdown_json),
      createdAt: r.created_at,
    }));
  }
}
