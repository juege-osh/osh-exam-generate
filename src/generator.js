const QUESTION_TYPES = ['radio', 'checkbox', 'trueOrfalse', 'completion', 'answer'];

export function generateExam(input = {}) {
  const sourceText = String(input.sourceText || '').trim();
  if (!sourceText) {
    throw new Error('sourceText is required');
  }

  const questionCount = clamp(toInt(input.questionCount, 10), 1, 80);
  const chunks = splitSource(sourceText);
  const title = clean(input.title) || '自动生成试卷';
  const tags = normalizeTags(input.tags);

  const questions = Array.from({ length: questionCount }, (_, index) => {
    const type = pickType(index, input.typeRatio);
    return buildQuestion(type, chunks[index % chunks.length], index, input);
  });

  const totalScore = questions.reduce((sum, item) => sum + item.score, 0);
  const passScore = toInt(input.passScore, Math.ceil(totalScore * 0.6));

  return {
    title,
    description: clean(input.description) || '由 OSH Exam Generate 根据课程或文档内容生成。',
    resourceType: clean(input.resourceType) || null,
    resourceId: input.resourceId == null || input.resourceId === '' ? null : Number(input.resourceId),
    expire: toInt(input.expire, Math.max(30, questionCount * 3)),
    passScore,
    totalScore,
    tags,
    questions,
    qualityReport: buildQualityReport(questions, chunks, questionCount),
  };
}

export function buildQualityReport(questions, sourceChunks = [], targetCount = 0) {
  const issues = [];
  const titles = questions.map((q) => clean(q.title).toLowerCase());
  const duplicateTitles = titles.filter((t, i) => titles.indexOf(t) !== i);
  if (duplicateTitles.length) {
    issues.push({ level: 'warn', code: 'duplicate_title', message: `发现 ${duplicateTitles.length} 处重复或相似题干` });
  }

  const missingRefs = questions.filter((q) => !Array.isArray(q.sourceRefs) || q.sourceRefs.length === 0);
  if (missingRefs.length) {
    issues.push({ level: 'error', code: 'missing_source_ref', message: `${missingRefs.length} 道题缺少资料引用` });
  }

  const formatErrors = questions.filter((q) => !validateQuestionFormat(q));
  if (formatErrors.length) {
    issues.push({ level: 'error', code: 'invalid_format', message: `${formatErrors.length} 道题答案或选项格式不符合主项目规范` });
  }

  const coveredChunks = new Set(
    questions.flatMap((q) => (q.sourceRefs || []).map((r) => clean(r.excerpt).slice(0, 40))),
  );
  const coverage = sourceChunks.length
    ? Math.round((Math.min(coveredChunks.size, sourceChunks.length) / sourceChunks.length) * 100)
    : 100;

  if (targetCount && questions.length < targetCount) {
    issues.push({ level: 'warn', code: 'insufficient_count', message: `目标 ${targetCount} 题，实际生成 ${questions.length} 题` });
  }

  if (coverage < 50 && sourceChunks.length > 2) {
    issues.push({ level: 'warn', code: 'low_coverage', message: `材料覆盖率约 ${coverage}%，建议补充题目或调整题量` });
  }

  const score = Math.max(0, 100 - issues.filter((i) => i.level === 'error').length * 25 - issues.filter((i) => i.level === 'warn').length * 8);

  return {
    score,
    coveragePercent: coverage,
    questionCount: questions.length,
    issues,
    readyToImport: issues.every((i) => i.level !== 'error'),
  };
}

function validateQuestionFormat(question) {
  if (!question.title || question.correctAnswer === undefined || question.correctAnswer === '') return false;
  if (question.type === 'radio' || question.type === 'checkbox') {
    if (!Array.isArray(question.options) || question.options.length < 2) return false;
  }
  if (question.type === 'trueOrfalse') {
    const ans = String(question.correctAnswer).toLowerCase();
    if (ans !== 'true' && ans !== 'false') return false;
  }
  return true;
}

export function toExamSaveDto(exam) {
  const totalScore = exam.questions.reduce((sum, item) => sum + toInt(item.score, 0), 0);
  const passScore = toInt(exam.passScore, Math.ceil(totalScore * 0.6));
  const now = new Date();
  const end = new Date('2099-12-31T23:59:59.000+08:00');
  return {
    title: exam.title,
    description: exam.description,
    totalScore,
    passScore,
    expire: toInt(exam.expire, Math.max(30, (exam.questions?.length || 1) * 3)),
    startTime: exam.startTime || now.toISOString(),
    endTime: exam.endTime || end.toISOString(),
    status: 1,
    resourceType: exam.resourceType || null,
    resourceId: exam.resourceId || null,
    tags: Array.isArray(exam.tags) ? exam.tags : [],
  };
}

export function normalizeAiExam(raw, input = {}) {
  const questions = Array.isArray(raw?.questions) ? raw.questions.map((item, index) => normalizeAiQuestion(item, input, index)) : [];
  const totalScore = questions.reduce((sum, item) => sum + toInt(item.score, 0), 0);
  const passScore = toInt(input.passScore, Math.ceil(totalScore * 0.6));
  return {
    title: clean(raw?.title) || clean(input.title) || '自动生成试卷',
    description: clean(raw?.description) || clean(input.description) || '由 DeepSeek 根据学习资料生成。',
    resourceType: clean(input.resourceType) || null,
    resourceId: input.resourceId == null || input.resourceId === '' ? null : Number(input.resourceId),
    expire: toInt(input.expire, Math.max(30, questions.length * 3)),
    passScore,
    totalScore,
    tags: normalizeTags(raw?.tags ?? input.tags),
    questions,
  };
}

function normalizeAiQuestion(question, input, index) {
  const type = QUESTION_TYPES.includes(question?.type) ? question.type : QUESTION_TYPES[index % QUESTION_TYPES.length];
  const defaultRef = {
    resourceType: clean(input.resourceType) || 'text',
    resourceId: input.resourceId == null || input.resourceId === '' ? null : Number(input.resourceId),
    title: clean(input.resourceTitle) || clean(input.title) || '生成来源',
    url: clean(input.resourceUrl) || '',
    excerpt: limit(clean(input.sourceText), 220),
  };
  const sourceRefs = Array.isArray(question?.sourceRefs) && question.sourceRefs.length
    ? question.sourceRefs.map((ref) => ({
      resourceType: clean(ref.resourceType) || defaultRef.resourceType,
      resourceId: ref.resourceId == null ? defaultRef.resourceId : Number(ref.resourceId),
      title: clean(ref.title) || defaultRef.title,
      url: clean(ref.url) || defaultRef.url,
      excerpt: limit(clean(ref.excerpt) || defaultRef.excerpt, 220),
    }))
    : [defaultRef];

  return {
    type,
    title: clean(question?.title) || `第 ${index + 1} 题`,
    options: type === 'radio' || type === 'checkbox'
      ? normalizeOptions(question?.options, type)
      : null,
    correctAnswer: normalizeCorrectAnswer(type, question?.correctAnswer),
    score: toInt(question?.score, type === 'answer' ? 10 : 5),
    remark: clean(question?.remark) || '',
    sourceRefs,
  };
}

function normalizeOptions(options, type) {
  const list = Array.isArray(options) ? options.map((item) => clean(item)).filter(Boolean) : [];
  if (type === 'radio') {
    while (list.length < 4) list.push(`选项 ${list.length + 1}`);
    return list.slice(0, 4);
  }
  while (list.length < 4) list.push(`选项 ${list.length + 1}`);
  return list.slice(0, 5);
}

function normalizeCorrectAnswer(type, value) {
  if (type === 'trueOrfalse') {
    const ans = String(value ?? '').toLowerCase();
    return ans === 'true' || ans === 'false' ? ans : 'true';
  }
  if (type === 'checkbox') {
    if (Array.isArray(value)) return value.map((item) => String(item)).join(',');
    const raw = String(value ?? '').trim();
    if (!raw) return '0';
    if (raw.startsWith('[')) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.map((item) => String(item)).join(',');
      } catch {
        return '0';
      }
    }
    return raw.replace(/\s+/g, '');
  }
  return String(value ?? '');
}

export function toQuestionSaveDto(examId, question) {
  return {
    examId,
    title: question.title,
    score: toInt(question.score, 5),
    type: question.type,
    remark: question.remark || '',
    options: Array.isArray(question.options) ? JSON.stringify(question.options) : null,
    correctAnswer: String(question.correctAnswer ?? ''),
  };
}

function buildQuestion(type, chunk, index, input) {
  const sourceRef = {
    resourceType: clean(input.resourceType) || 'text',
    resourceId: input.resourceId == null || input.resourceId === '' ? null : Number(input.resourceId),
    title: clean(input.resourceTitle) || clean(input.title) || '生成来源',
    url: clean(input.resourceUrl) || '',
    excerpt: limit(chunk, 220),
  };

  if (type === 'radio') {
    return {
      type,
      title: `单选题：以下哪项最符合材料要点？（第 ${index + 1} 题）`,
      options: [limit(chunk, 64), '与材料无关的描述', '只适用于其他章节', '无法从材料推出'],
      correctAnswer: '0',
      score: 5,
      remark: `答案依据：${limit(chunk, 180)}`,
      sourceRefs: [sourceRef],
    };
  }

  if (type === 'checkbox') {
    return {
      type,
      title: `多选题：根据材料，哪些内容可以作为复习要点？（第 ${index + 1} 题）`,
      options: [limit(chunk, 54), '需要结合上下文理解', '完全脱离材料主题', '与课程目标无关'],
      correctAnswer: '0,1',
      score: 5,
      remark: `答案依据：${limit(chunk, 180)}`,
      sourceRefs: [sourceRef],
    };
  }

  if (type === 'trueOrfalse') {
    return {
      type,
      title: `判断题：材料中的知识点需要结合上下文理解。（第 ${index + 1} 题）`,
      correctAnswer: 'true',
      score: 5,
      remark: `答案依据：${limit(chunk, 180)}`,
      sourceRefs: [sourceRef],
    };
  }

  if (type === 'completion') {
    return {
      type,
      title: `填空题：请写出材料中的一个关键概念或结论。（第 ${index + 1} 题）`,
      correctAnswer: limit(chunk, 40),
      score: 5,
      remark: `参考答案可接受同义表述：${limit(chunk, 180)}`,
      sourceRefs: [sourceRef],
    };
  }

  return {
    type: 'answer',
    title: `简答题：结合材料说明该知识点的含义和适用场景。（第 ${index + 1} 题）`,
    correctAnswer: limit(chunk, 160),
    score: 10,
    remark: `评分参考：围绕材料核心内容作答即可。${limit(chunk, 140)}`,
    sourceRefs: [sourceRef],
  };
}

function pickType(index, ratio) {
  if (!ratio || typeof ratio !== 'object') {
    return QUESTION_TYPES[index % QUESTION_TYPES.length];
  }
  const expanded = [];
  for (const type of QUESTION_TYPES) {
    const count = clamp(toInt(ratio[type], 0), 0, 80);
    for (let i = 0; i < count; i++) expanded.push(type);
  }
  return expanded.length ? expanded[index % expanded.length] : QUESTION_TYPES[index % QUESTION_TYPES.length];
}

function splitSource(text) {
  const normalized = text
    .replace(/\r/g, '\n')
    .replace(/[#>*`|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const parts = normalized
    .split(/[。！？!?；;\n.]/)
    .map((item) => item.trim())
    .filter((item) => item.length >= 4);
  return parts.length ? parts : [limit(normalized, 240)];
}

function normalizeTags(tags) {
  if (Array.isArray(tags)) {
    const result = tags.map(clean).filter(Boolean);
    return result.length ? result : ['自动生成'];
  }
  if (typeof tags === 'string') {
    const result = tags.split(',').map(clean).filter(Boolean);
    return result.length ? result : ['自动生成'];
  }
  return ['自动生成'];
}

function clean(value) {
  return String(value ?? '').trim();
}

function toInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function limit(text, max) {
  const value = clean(text);
  return value.length <= max ? value : value.slice(0, max);
}
