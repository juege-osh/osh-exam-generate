import { getConfig } from './env.js';
import {
  EXAM_GENERATE_SYSTEM_PROMPT,
  buildExamGenerateUserPrompt,
} from './prompts/examGeneratePrompt.js';
import { normalizeAiExam, buildQualityReport } from './generator.js';

export async function generateExamWithDeepSeek(input = {}, options = {}) {
  const config = getConfig();
  const apiKey = options.apiKey || config.deepseekApiKey;
  if (!apiKey) throw new Error('DEEPSEEK_API_KEY is required');

  const sourceText = String(input.sourceText || '').trim();
  if (!sourceText) throw new Error('sourceText is required');

  const questionCount = Number(input.questionCount || config.defaultQuestionCount || 10);
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const userPrompt = buildExamGenerateUserPrompt({
    resourceType: input.resourceType || 'text',
    resourceId: input.resourceId,
    resourceTitle: input.resourceTitle || input.title || '学习资料',
    resourceUrl: input.resourceUrl || '',
    questionCount,
    sourceText,
    chunks: input.chunks || [],
  });

  const raw = await callDeepSeek({
    fetchImpl,
    apiKey,
    apiBase: options.apiBase || config.deepseekApiBase,
    model: options.model || config.deepseekModel,
    systemPrompt: EXAM_GENERATE_SYSTEM_PROMPT,
    userPrompt,
    temperature: options.temperature ?? 0.4,
  });

  const parsed = parseJsonPayload(raw);
  const exam = normalizeAiExam(parsed, {
    ...input,
    questionCount,
    sourceText,
  });
  exam.qualityReport = buildQualityReport(exam.questions, splitSource(sourceText), questionCount);
  exam.aiGenerated = true;
  return exam;
}

async function callDeepSeek({
  fetchImpl,
  apiKey,
  apiBase,
  model,
  systemPrompt,
  userPrompt,
  temperature,
}) {
  const res = await fetchImpl(`${apiBase}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`DeepSeek invalid response: ${text.slice(0, 300)}`);
  }
  if (!res.ok) {
    throw new Error(data?.error?.message || `DeepSeek HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error('DeepSeek returned empty content');
  return content;
}

function parseJsonPayload(raw) {
  const trimmed = String(raw).trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('DeepSeek output is not valid JSON');
    return JSON.parse(match[0]);
  }
}

function splitSource(text) {
  return String(text)
    .replace(/\r/g, '\n')
    .split(/\n+/)
    .map((item) => item.trim())
    .filter(Boolean);
}
