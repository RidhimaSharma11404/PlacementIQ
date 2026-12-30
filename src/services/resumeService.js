import crypto from 'node:crypto';
import { badRequest, notFound } from '../middleware/errors.js';

const SKILL_TAXONOMY = [
  'javascript', 'typescript', 'python', 'java', 'c++', 'go', 'sql',
  'node.js', 'express', 'react', 'next.js', 'flask', 'django', 'spring boot',
  'postgresql', 'mysql', 'mongodb', 'redis', 'sqlite',
  'docker', 'kubernetes', 'aws', 'gcp', 'azure', 'ci/cd', 'linux', 'git',
  'rest api', 'graphql', 'websockets', 'microservices', 'kafka', 'grpc',
  'jwt', 'oauth', 'system design', 'data structures', 'algorithms',
  'operating systems', 'dbms', 'computer networks', 'oop',
  'unit testing', 'jest', 'pytest', 'machine learning', 'nlp', 'pandas',
  'html', 'css', 'tailwind', 'rate limiting', 'caching', 'nginx',
];

const SKILL_ALIASES = {
  nodejs: 'node.js',
  'node js': 'node.js',
  reactjs: 'react',
  'react.js': 'react',
  postgres: 'postgresql',
  restful: 'rest api',
  'rest apis': 'rest api',
  'rest api': 'rest api',
  dsa: 'data structures',
  os: 'operating systems',
  cn: 'computer networks',
  cicd: 'ci/cd',
  'ci cd': 'ci/cd',
  k8s: 'kubernetes',
  ml: 'machine learning',
};

const ACTION_VERBS = [
  'architected', 'built', 'designed', 'developed', 'implemented', 'engineered',
  'optimized', 'reduced', 'improved', 'automated', 'deployed', 'scaled',
  'migrated', 'created', 'led', 'delivered', 'integrated', 'refactored', 'tested',
];

const SECTION_PATTERNS = {
  contact: /(email|@|github\.com|linkedin\.com|phone|\+\d)/i,
  education: /(education|b\.?tech|b\.?e\.?|bachelor|university|college|cgpa|gpa)/i,
  experience: /(experience|intern|internship|engineer|developer|worked)/i,
  projects: /(projects?|built|developed|architected|github)/i,
  skills: /(skills?|technologies|tech stack|languages|frameworks)/i,
};

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractSkills(text) {
  const lower = ` ${text.toLowerCase()} `;
  const found = new Set();

  for (const skill of SKILL_TAXONOMY) {
    const pattern = new RegExp(`(^|[^a-z0-9+#])${escapeRegExp(skill)}([^a-z0-9+#]|$)`, 'i');
    if (pattern.test(lower)) {
      found.add(skill);
    }
  }
  for (const [alias, canonical] of Object.entries(SKILL_ALIASES)) {
    const pattern = new RegExp(`(^|[^a-z0-9+#])${escapeRegExp(alias)}([^a-z0-9+#]|$)`, 'i');
    if (pattern.test(lower)) {
      found.add(canonical);
    }
  }
  return Array.from(found).sort();
}

export function analyzeResumeText(content, jobDescription = '') {
  const cleanResume = String(content || '').trim();
  const cleanJd = String(jobDescription || '').trim();

  const words = cleanResume.split(/\s+/).filter(Boolean);
  const resumeSkills = extractSkills(cleanResume);
  const jdSkills = cleanJd ? extractSkills(cleanJd) : [];

  const resumeSkillSet = new Set(resumeSkills);
  const matchedSkills = jdSkills.filter((s) => resumeSkillSet.has(s));
  const missingSkills = jdSkills.filter((s) => !resumeSkillSet.has(s));

  // Section completeness score (0-100)
  const detectedSections = {};
  let sectionHits = 0;
  for (const [section, regex] of Object.entries(SECTION_PATTERNS)) {
    const hit = regex.test(cleanResume);
    detectedSections[section] = hit;
    if (hit) sectionHits += 1;
  }
  const sectionScore = Math.round((sectionHits / Object.keys(SECTION_PATTERNS).length) * 100);

  // Action verbs & quantified impact score
  const lower = cleanResume.toLowerCase();
  const usedVerbs = ACTION_VERBS.filter((v) => new RegExp(`\\b${v}\\b`, 'i').test(lower));
  const metricMatches = cleanResume.match(/\b\d+(\.\d+)?(%|\+|x|ms|s|k|m|\s*(users|requests|endpoints|rps|jobs|tests|queries))/gi) || [];
  const verbScore = Math.min(100, Math.round((usedVerbs.length / 6) * 100));
  const impactScore = Math.min(100, Math.round((metricMatches.length / 4) * 100));
  const skillBreadthScore = Math.min(100, Math.round((resumeSkills.length / 10) * 100));
  const lengthScore = words.length >= 120 && words.length <= 900 ? 100 : words.length >= 60 ? 70 : 40;

  const atsScore = Math.round(
    sectionScore * 0.25 +
      skillBreadthScore * 0.25 +
      verbScore * 0.2 +
      impactScore * 0.15 +
      lengthScore * 0.15
  );

  // JD match score
  let matchScore;
  if (jdSkills.length > 0) {
    const skillMatchPct = (matchedSkills.length / jdSkills.length) * 100;
    matchScore = Math.round(skillMatchPct * 0.8 + atsScore * 0.2);
  } else {
    matchScore = atsScore;
  }

  const strengths = [];
  const recommendations = [];

  if (sectionScore >= 80) strengths.push('Strong resume structure with core sections clearly present.');
  else recommendations.push('Add missing standard sections (Contact, Education, Skills, Projects, Experience).');

  if (usedVerbs.length >= 4) strengths.push(`Uses strong engineering action verbs (${usedVerbs.slice(0, 5).join(', ')}).`);
  else recommendations.push('Start bullet points with measurable action verbs like "Architected", "Optimized", or "Reduced".');

  if (metricMatches.length >= 2) strengths.push(`Quantifies impact with ${metricMatches.length} concrete metric(s).`);
  else recommendations.push('Add quantified metrics (e.g., "reduced p95 latency by 35%", "built 15+ REST endpoints").');

  if (resumeSkills.length >= 8) strengths.push(`Solid technical breadth (${resumeSkills.length} detected skills).`);
  else recommendations.push('List relevant languages, databases, frameworks, and CS fundamentals explicitly.');

  if (missingSkills.length > 0) {
    recommendations.push(`Bridge JD skill gaps by adding or practicing: ${missingSkills.slice(0, 6).join(', ')}.`);
  } else if (jdSkills.length > 0) {
    strengths.push('Matches every key technical skill detected in the target job description.');
  }

  if (words.length < 120) {
    recommendations.push('Expand project bullet points with architecture details and trade-offs (aim for 250–650 words).');
  }

  return {
    atsScore,
    matchScore,
    extractedSkills: resumeSkills,
    matchedSkills,
    missingSkills,
    strengths,
    recommendations,
    sectionScores: {
      structure: sectionScore,
      skills: skillBreadthScore,
      actionVerbs: verbScore,
      quantifiedImpact: impactScore,
      length: lengthScore,
      detectedSections,
      wordCount: words.length,
    },
  };
}

function formatResumeRow(row) {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    filename: row.filename,
    content: row.content,
    jobDescription: row.job_description,
    atsScore: row.ats_score,
    matchScore: row.match_score,
    extractedSkills: JSON.parse(row.extracted_skills_json),
    missingSkills: JSON.parse(row.missing_skills_json),
    matchedSkills: JSON.parse(row.matched_skills_json),
    strengths: JSON.parse(row.strengths_json),
    recommendations: JSON.parse(row.recommendations_json),
    sectionScores: JSON.parse(row.section_scores_json),
    createdAt: row.created_at,
  };
}

export class ResumeService {
  constructor(db) {
    this.db = db;
  }

  analyzeAndSave(userId, { title, filename = null, content, jobDescription = '' }) {
    const cleanContent = typeof content === 'string' ? content.trim() : '';
    if (cleanContent.length < 30) {
      throw badRequest('Resume content must be at least 30 characters');
    }
    const cleanTitle =
      typeof title === 'string' && title.trim() ? title.trim().slice(0, 100) : 'Resume Analysis';
    const analysis = analyzeResumeText(cleanContent, jobDescription);
    const id = `res_${crypto.randomBytes(6).toString('hex')}`;
    const now = Date.now();

    this.db
      .prepare(`
        INSERT INTO resumes (
          id, user_id, title, filename, content, job_description,
          ats_score, match_score, extracted_skills_json, missing_skills_json,
          matched_skills_json, strengths_json, recommendations_json,
          section_scores_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        id,
        userId,
        cleanTitle,
        filename ? String(filename).slice(0, 120) : null,
        cleanContent,
        String(jobDescription || '').trim(),
        analysis.atsScore,
        analysis.matchScore,
        JSON.stringify(analysis.extractedSkills),
        JSON.stringify(analysis.missingSkills),
        JSON.stringify(analysis.matchedSkills),
        JSON.stringify(analysis.strengths),
        JSON.stringify(analysis.recommendations),
        JSON.stringify(analysis.sectionScores),
        now
      );

    return formatResumeRow(this.db.prepare('SELECT * FROM resumes WHERE id = ?').get(id));
  }

  listByUser(userId) {
    return this.db
      .prepare('SELECT * FROM resumes WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
      .all(userId)
      .map(formatResumeRow);
  }

  getById(userId, resumeId) {
    const row = this.db
      .prepare('SELECT * FROM resumes WHERE id = ? AND user_id = ?')
      .get(resumeId, userId);
    if (!row) throw notFound('Resume analysis not found');
    return formatResumeRow(row);
  }

  delete(userId, resumeId) {
    const res = this.db
      .prepare('DELETE FROM resumes WHERE id = ? AND user_id = ?')
      .run(resumeId, userId);
    if (res.changes === 0) throw notFound('Resume analysis not found');
    return { deleted: true, id: resumeId };
  }
}
