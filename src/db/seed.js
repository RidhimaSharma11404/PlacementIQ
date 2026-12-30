import crypto from 'node:crypto';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.startsWith('scrypt:')) return false;
  const [, salt, originalHex] = stored.split(':');
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

const QUESTIONS = [
  // Aptitude - Quantitative
  {
    id: 'apt_q1',
    category: 'aptitude',
    topic: 'Quantitative',
    difficulty: 'easy',
    prompt: 'A train 150m long passes a pole in 15 seconds. What is its speed in km/h?',
    options: ['32 km/h', '36 km/h', '40 km/h', '45 km/h'],
    correctIndex: 1,
    explanation: 'Speed = 150 / 15 = 10 m/s. Converting to km/h: 10 * 18/5 = 36 km/h.',
  },
  {
    id: 'apt_q2',
    category: 'aptitude',
    topic: 'Quantitative',
    difficulty: 'medium',
    prompt: 'If 20% of A equals 30% of B, and B is 40% of C, what percent of C is A?',
    options: ['40%', '50%', '60%', '75%'],
    correctIndex: 2,
    explanation: '0.2A = 0.3B => A = 1.5B. Since B = 0.4C, A = 1.5 * 0.4C = 0.6C = 60% of C.',
  },
  {
    id: 'apt_q3',
    category: 'aptitude',
    topic: 'Quantitative',
    difficulty: 'medium',
    prompt: 'A and B can complete a task in 12 days and 18 days respectively. Working together, in how many days will they finish?',
    options: ['6.4 days', '7.2 days', '8 days', '9 days'],
    correctIndex: 1,
    explanation: 'Combined rate = 1/12 + 1/18 = 5/36 per day. Time = 36/5 = 7.2 days.',
  },
  {
    id: 'apt_q4',
    category: 'aptitude',
    topic: 'Quantitative',
    difficulty: 'hard',
    prompt: 'Two fair dice are rolled. What is the probability that the sum is a prime number?',
    options: ['1/3', '5/12', '7/18', '1/2'],
    correctIndex: 1,
    explanation: 'Prime sums (2,3,5,7,11) have 1+2+4+6+2 = 15 outcomes out of 36 => 15/36 = 5/12.',
  },
  // Aptitude - Logical
  {
    id: 'apt_l1',
    category: 'aptitude',
    topic: 'Logical Reasoning',
    difficulty: 'easy',
    prompt: 'Find the next number in the sequence: 2, 6, 12, 20, 30, ?',
    options: ['38', '40', '42', '44'],
    correctIndex: 2,
    explanation: 'Differences increase by 2 (+4, +6, +8, +10, +12). 30 + 12 = 42 (pattern n*(n+1)).',
  },
  {
    id: 'apt_l2',
    category: 'aptitude',
    topic: 'Logical Reasoning',
    difficulty: 'medium',
    prompt: 'All servers are nodes. Some nodes are clusters. Which conclusion definitely follows?',
    options: [
      'All servers are clusters',
      'Some clusters are nodes',
      'No server is a cluster',
      'All clusters are servers',
    ],
    correctIndex: 1,
    explanation: 'Since some nodes are clusters, by symmetric conversion some clusters must be nodes.',
  },
  {
    id: 'apt_l3',
    category: 'aptitude',
    topic: 'Logical Reasoning',
    difficulty: 'medium',
    prompt: 'In a certain code, NODE is written as OPEF. How is CODE written in the same code?',
    options: ['DPEF', 'DPCF', 'EOEF', 'CPDE'],
    correctIndex: 0,
    explanation: 'Each letter shifts forward by +1: C->D, O->P, D->E, E->F.',
  },
  {
    id: 'apt_l4',
    category: 'aptitude',
    topic: 'Logical Reasoning',
    difficulty: 'hard',
    prompt: 'Five people sit in a row. A sits left of B, C sits right of B, D sits between A and B, and E is at the far right. Who is in the middle?',
    options: ['A', 'B', 'C', 'D'],
    correctIndex: 1,
    explanation: 'Order from left to right is A, D, B, C, E. The 3rd (middle) person is B.',
  },
  // Aptitude - Verbal
  {
    id: 'apt_v1',
    category: 'aptitude',
    topic: 'Verbal Ability',
    difficulty: 'easy',
    prompt: 'Choose the word closest in meaning to "MITIGATE".',
    options: ['Worsen', 'Alleviate', 'Accelerate', 'Ignore'],
    correctIndex: 1,
    explanation: 'Mitigate means to make less severe or painful, closest to alleviate.',
  },
  {
    id: 'apt_v2',
    category: 'aptitude',
    topic: 'Verbal Ability',
    difficulty: 'medium',
    prompt: 'Select the grammatically correct sentence.',
    options: [
      'Neither the manager nor the engineers was aware of the outage.',
      'Neither the manager nor the engineers were aware of the outage.',
      'Neither the manager or the engineers were aware of the outage.',
      'Neither the manager nor the engineers is aware of the outage.',
    ],
    correctIndex: 1,
    explanation: 'With "neither...nor", the verb agrees with the closer subject ("engineers" -> "were").',
  },

  // CS Fundamentals - OS
  {
    id: 'cs_os1',
    category: 'cs',
    topic: 'Operating Systems',
    difficulty: 'easy',
    prompt: 'Which condition is NOT one of the four Coffman conditions required for deadlock?',
    options: ['Mutual Exclusion', 'Hold and Wait', 'Preemption', 'Circular Wait'],
    correctIndex: 2,
    explanation: 'Deadlock requires NO Preemption. Allowing preemption prevents deadlock.',
  },
  {
    id: 'cs_os2',
    category: 'cs',
    topic: 'Operating Systems',
    difficulty: 'medium',
    prompt: 'What is thrashing in a virtual memory system?',
    options: [
      'CPU overheating under heavy arithmetic load',
      'Spending more time swapping pages than executing instructions',
      'Fragmenting contiguous disk sectors',
      'A process blocking forever on a mutex',
    ],
    correctIndex: 1,
    explanation: 'Thrashing occurs when working sets exceed physical RAM, causing continuous page faults.',
  },
  {
    id: 'cs_os3',
    category: 'cs',
    topic: 'Operating Systems',
    difficulty: 'medium',
    prompt: 'Which scheduling algorithm minimizes average waiting time for a known set of burst times?',
    options: ['Round Robin', 'First-Come First-Served', 'Shortest Job First (SJF)', 'Priority Aging'],
    correctIndex: 2,
    explanation: 'SJF (non-preemptive) / SRTF (preemptive) provably achieves minimum average waiting time.',
  },
  // CS Fundamentals - DBMS
  {
    id: 'cs_db1',
    category: 'cs',
    topic: 'DBMS',
    difficulty: 'easy',
    prompt: 'What does the "I" in ACID database transactions stand for?',
    options: ['Integrity', 'Isolation', 'Immutability', 'Indexing'],
    correctIndex: 1,
    explanation: 'ACID stands for Atomicity, Consistency, Isolation, and Durability.',
  },
  {
    id: 'cs_db2',
    category: 'cs',
    topic: 'DBMS',
    difficulty: 'medium',
    prompt: 'Which data structure is most commonly used by PostgreSQL/MySQL B-tree indexes for fast range queries?',
    options: ['Hash Table', 'B+ Tree', 'Adjacency List', 'Skip Graph'],
    correctIndex: 1,
    explanation: 'B+ Trees keep sorted keys in linked leaf nodes, making both point lookups and range scans fast.',
  },
  {
    id: 'cs_db3',
    category: 'cs',
    topic: 'DBMS',
    difficulty: 'hard',
    prompt: 'Which SQL isolation phenomenon occurs when a transaction re-runs a range query and sees newly inserted rows from another committed transaction?',
    options: ['Dirty Read', 'Non-Repeatable Read', 'Phantom Read', 'Lost Update'],
    correctIndex: 2,
    explanation: 'Phantom reads occur when new rows matching a WHERE predicate appear between two reads.',
  },
  // CS Fundamentals - Computer Networks
  {
    id: 'cs_cn1',
    category: 'cs',
    topic: 'Computer Networks',
    difficulty: 'easy',
    prompt: 'Which HTTP status code best represents a rate limit being exceeded?',
    options: ['401', '403', '429', '503'],
    correctIndex: 2,
    explanation: '429 Too Many Requests signals that the client has exceeded its allowed request rate.',
  },
  {
    id: 'cs_cn2',
    category: 'cs',
    topic: 'Computer Networks',
    difficulty: 'medium',
    prompt: 'What is the purpose of the TCP three-way handshake (SYN, SYN-ACK, ACK)?',
    options: [
      'Encrypt payload bytes with TLS',
      'Establish reliable connection state and synchronize sequence numbers',
      'Resolve a domain name to an IP address',
      'Compress HTTP headers',
    ],
    correctIndex: 1,
    explanation: 'The 3-way handshake confirms both peers are reachable and synchronizes initial sequence numbers.',
  },
  // CS Fundamentals - DSA & OOP
  {
    id: 'cs_dsa1',
    category: 'cs',
    topic: 'Data Structures',
    difficulty: 'easy',
    prompt: 'What is the average-case time complexity of lookup in a well-sized hash table?',
    options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
    correctIndex: 0,
    explanation: 'With a good hash function and bounded load factor, lookups average O(1).',
  },
  {
    id: 'cs_dsa2',
    category: 'cs',
    topic: 'Data Structures',
    difficulty: 'medium',
    prompt: 'Which traversal of a Binary Search Tree (BST) yields node values in sorted ascending order?',
    options: ['Pre-order', 'In-order', 'Post-order', 'Level-order'],
    correctIndex: 1,
    explanation: 'In-order traversal (Left, Root, Right) visits BST keys in ascending sorted order.',
  },
  {
    id: 'cs_oop1',
    category: 'cs',
    topic: 'OOP & Design',
    difficulty: 'medium',
    prompt: 'Which SOLID principle states that objects of a superclass should be replaceable with objects of a subclass without breaking correctness?',
    options: [
      'Single Responsibility Principle',
      'Open/Closed Principle',
      'Liskov Substitution Principle',
      'Dependency Inversion Principle',
    ],
    correctIndex: 2,
    explanation: 'Liskov Substitution Principle (LSP) ensures subtypes honor their base type contracts.',
  },
  {
    id: 'cs_oop2',
    category: 'cs',
    topic: 'OOP & Design',
    difficulty: 'hard',
    prompt: 'In RESTful API design, which HTTP method is generally expected to be both safe AND idempotent?',
    options: ['POST', 'GET', 'PUT', 'PATCH'],
    correctIndex: 1,
    explanation: 'GET is safe (no side effects) and idempotent. PUT is idempotent but mutates state (not safe).',
  },
];

const CODING_PROBLEMS = [
  {
    id: 'prob_two_sum',
    slug: 'two-sum',
    title: 'Two Sum',
    difficulty: 'easy',
    topic: 'Arrays & Hashing',
    description:
      'Given an array of integers `nums` and an integer `target`, return the indices of the two numbers such that they add up to `target`. Return them in ascending order. Assume exactly one valid solution exists.',
    constraints: ['2 <= nums.length <= 10^4', '-10^9 <= nums[i], target <= 10^9', 'Target O(n) time complexity'],
    examples: [
      { input: 'nums = [2, 7, 11, 15], target = 9', output: '[0, 1]' },
      { input: 'nums = [3, 2, 4], target = 6', output: '[1, 2]' },
    ],
    fnName: 'twoSum',
    starterCode: `function twoSum(nums, target) {\n  // Return indices [i, j] with nums[i] + nums[j] === target\n  const seen = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    const need = target - nums[i];\n    if (seen.has(need)) return [seen.get(need), i];\n    seen.set(nums[i], i);\n  }\n  return [];\n}\n`,
    testCases: [
      { args: [[2, 7, 11, 15], 9], expected: [0, 1] },
      { args: [[3, 2, 4], 6], expected: [1, 2] },
      { args: [[3, 3], 6], expected: [0, 1] },
      { args: [[-1, -2, -3, -4, -5], -8], expected: [2, 4] },
    ],
  },
  {
    id: 'prob_valid_parens',
    slug: 'valid-parentheses',
    title: 'Valid Parentheses',
    difficulty: 'easy',
    topic: 'Stacks',
    description:
      'Given a string `s` containing only `(`, `)`, `{`, `}`, `[` and `]`, determine if the input string is valid. Brackets must close in the correct order and match their opening type.',
    constraints: ['1 <= s.length <= 10^4', 's consists only of parentheses characters'],
    examples: [
      { input: 's = "()[]{}"', output: 'true' },
      { input: 's = "(]"', output: 'false' },
    ],
    fnName: 'isValid',
    starterCode: `function isValid(s) {\n  // Write your solution using a stack\n  return false;\n}\n`,
    testCases: [
      { args: ['()'], expected: true },
      { args: ['()[]{}'], expected: true },
      { args: ['(]'], expected: false },
      { args: ['([{}])'], expected: true },
      { args: ['((('], expected: false },
    ],
  },
  {
    id: 'prob_max_subarray',
    slug: 'maximum-subarray',
    title: 'Maximum Subarray (Kadane)',
    difficulty: 'medium',
    topic: 'Dynamic Programming',
    description:
      'Given an integer array `nums`, find the contiguous subarray with the largest sum and return its sum.',
    constraints: ['1 <= nums.length <= 10^5', '-10^4 <= nums[i] <= 10^4', 'Aim for O(n) time, O(1) space'],
    examples: [
      { input: 'nums = [-2,1,-3,4,-1,2,1,-5,4]', output: '6' },
      { input: 'nums = [5,4,-1,7,8]', output: '23' },
    ],
    fnName: 'maxSubArray',
    starterCode: `function maxSubArray(nums) {\n  // Implement Kadane's algorithm\n  let best = nums[0];\n  let current = nums[0];\n  for (let i = 1; i < nums.length; i++) {\n    current = Math.max(nums[i], current + nums[i]);\n    best = Math.max(best, current);\n  }\n  return best;\n}\n`,
    testCases: [
      { args: [[-2, 1, -3, 4, -1, 2, 1, -5, 4]], expected: 6 },
      { args: [[1]], expected: 1 },
      { args: [[5, 4, -1, 7, 8]], expected: 23 },
      { args: [[-5, -2, -9]], expected: -2 },
    ],
  },
  {
    id: 'prob_group_anagrams',
    slug: 'group-anagrams',
    title: 'Valid Anagram Check',
    difficulty: 'easy',
    topic: 'Strings & Hashing',
    description:
      'Given two strings `s` and `t`, return `true` if `t` is an anagram of `s`, and `false` otherwise.',
    constraints: ['1 <= s.length, t.length <= 5 * 10^4', 'Lowercase English letters'],
    examples: [
      { input: 's = "anagram", t = "nagaram"', output: 'true' },
      { input: 's = "rat", t = "car"', output: 'false' },
    ],
    fnName: 'isAnagram',
    starterCode: `function isAnagram(s, t) {\n  // Return true if s and t contain the same character frequencies\n  if (s.length !== t.length) return false;\n  return false;\n}\n`,
    testCases: [
      { args: ['anagram', 'nagaram'], expected: true },
      { args: ['rat', 'car'], expected: false },
      { args: ['listen', 'silent'], expected: true },
      { args: ['a', 'ab'], expected: false },
    ],
  },
  {
    id: 'prob_merge_intervals',
    slug: 'merge-intervals',
    title: 'Merge Overlapping Intervals',
    difficulty: 'medium',
    topic: 'Sorting & Intervals',
    description:
      'Given an array of intervals `[start, end]`, merge all overlapping intervals and return an array of the non-overlapping intervals sorted by start time.',
    constraints: ['1 <= intervals.length <= 10^4', 'intervals[i].length === 2'],
    examples: [
      { input: 'intervals = [[1,3],[2,6],[8,10],[15,18]]', output: '[[1,6],[8,10],[15,18]]' },
      { input: 'intervals = [[1,4],[4,5]]', output: '[[1,5]]' },
    ],
    fnName: 'mergeIntervals',
    starterCode: `function mergeIntervals(intervals) {\n  // Sort by start time and merge overlapping ranges\n  return intervals;\n}\n`,
    testCases: [
      { args: [[[1, 3], [2, 6], [8, 10], [15, 18]]], expected: [[1, 6], [8, 10], [15, 18]] },
      { args: [[[1, 4], [4, 5]]], expected: [[1, 5]] },
      { args: [[[5, 7], [1, 3], [2, 6]]], expected: [[1, 7]] },
    ],
  },
];

export function seedDatabase(db) {
  const insertQuestion = db.prepare(`
    INSERT OR IGNORE INTO questions
      (id, category, topic, difficulty, prompt, options_json, correct_index, explanation)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const q of QUESTIONS) {
    insertQuestion.run(
      q.id,
      q.category,
      q.topic,
      q.difficulty,
      q.prompt,
      JSON.stringify(q.options),
      q.correctIndex,
      q.explanation
    );
  }

  const insertProblem = db.prepare(`
    INSERT OR IGNORE INTO coding_problems
      (id, slug, title, difficulty, topic, description, constraints_json, examples_json, fn_name, starter_code, test_cases_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const p of CODING_PROBLEMS) {
    insertProblem.run(
      p.id,
      p.slug,
      p.title,
      p.difficulty,
      p.topic,
      p.description,
      JSON.stringify(p.constraints),
      JSON.stringify(p.examples),
      p.fnName,
      p.starterCode,
      JSON.stringify(p.testCases)
    );
  }

  // Create demo student account for instant exploration
  const demoEmail = 'demo@placement.dev';
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(demoEmail);
  if (!existing) {
    const now = Date.now();
    db.prepare(`
      INSERT INTO users (id, name, email, password_hash, role, target_role, graduation_year, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'student', ?, ?, ?, ?)
    `).run(
      'usr_demo_student',
      'Aarav Sharma',
      demoEmail,
      hashPassword('Demo@1234'),
      'Backend / Full-Stack SDE',
      2027,
      now,
      now
    );
  }
}
