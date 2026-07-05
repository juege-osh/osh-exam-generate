import { toExamSaveDto, toQuestionSaveDto } from './generator.js';

export async function importExamToOsh(exam, options = {}) {
  const { baseUrl, fetchImpl, headers } = resolveClient(options);
  const examPayload = await postJson(fetchImpl, `${baseUrl}/exam/save`, toExamSaveDto(exam), headers);
  const examId = examPayload?.data ?? examPayload;
  if (!examId) {
    throw new Error(`主项目未返回 examId：${JSON.stringify(examPayload)}`);
  }

  const questionIds = [];
  for (const question of exam.questions || []) {
    const questionPayload = await postJson(
      fetchImpl,
      `${baseUrl}/exam/question/save`,
      toQuestionSaveDto(examId, question),
      headers,
    );
    const questionId = questionPayload?.data ?? questionPayload;
    if (!questionId) {
      throw new Error(`题目导入失败：${question.title}`);
    }
    questionIds.push(questionId);
  }

  return {
    examId,
    questionIds,
    questionCount: questionIds.length,
  };
}

export async function searchExamsFromOsh(search = {}, options = {}) {
  const { baseUrl, fetchImpl, headers } = resolveClient(options);
  const payload = {
    pageNum: search.pageNum ?? 1,
    pageSize: search.pageSize ?? 20,
    keyword: search.keyword || undefined,
    tag: search.tag || undefined,
    resourceType: search.resourceType || undefined,
    resourceId: search.resourceId || undefined,
  };
  const data = await postJson(fetchImpl, `${baseUrl}/exam/search`, payload, headers);
  const rows = (data?.rows || []).map(normalizeExamRow);
  return {
    total: Number(data?.total ?? rows.length),
    pageNum: Number(data?.pageNum ?? payload.pageNum),
    pageSize: Number(data?.pageSize ?? payload.pageSize),
    rows,
  };
}

export async function deleteExamFromOsh(examId, options = {}) {
  const { baseUrl, fetchImpl, headers } = resolveClient(options);
  if (!examId) throw new Error('examId is required');
  await postJson(fetchImpl, `${baseUrl}/exam/delete?id=${encodeURIComponent(examId)}`, null, headers);
  return { examId: String(examId), deleted: true };
}

function normalizeExamRow(row) {
  return {
    id: row.id,
    title: row.title || '',
    totalScore: row.total_score ?? row.totalScore ?? null,
    passScore: row.pass_score ?? row.passScore ?? null,
    expire: row.expire ?? null,
    questionCount: row.question_count ?? row.questionCount ?? 0,
    status: row.status ?? null,
    description: row.description || '',
    resourceType: row.resource_type ?? row.resourceType ?? null,
    resourceId: row.resource_id ?? row.resourceId ?? null,
    tags: Array.isArray(row.tags) ? row.tags : [],
    startTime: row.start_time ?? row.startTime ?? null,
    endTime: row.end_time ?? row.endTime ?? null,
  };
}

function resolveClient(options = {}) {
  const baseUrl = normalizeBaseUrl(options.baseUrl || process.env.OSH_API_BASE);
  if (!baseUrl) throw new Error('OSH API base URL is required');

  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch is not available; Node.js >= 18 is required');
  }

  return {
    baseUrl,
    fetchImpl,
    headers: buildHeaders(options),
  };
}

function buildHeaders(options) {
  const token = options.token || process.env.OSH_TOKEN || '';
  const appid = options.appid || process.env.OSH_APPID || '';
  const headers = {
    'content-type': 'application/json',
  };
  if (appid) headers.appid = appid;
  if (token) {
    headers.token = token;
    headers.Authorization = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
  }
  return headers;
}

async function postJson(fetchImpl, url, body, headers) {
  const res = await fetchImpl(url, {
    method: 'POST',
    headers,
    body: body == null ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${text}`);
  }
  if (data && data.code !== 200) {
    throw new Error(data.msg || `接口返回失败：${text}`);
  }
  return data?.data ?? data;
}

function normalizeBaseUrl(baseUrl) {
  const value = String(baseUrl || '').trim();
  if (!value) return '';
  return value.replace(/\/+$/, '');
}
