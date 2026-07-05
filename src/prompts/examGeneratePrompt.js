export const EXAM_GENERATE_SYSTEM_PROMPT = `You are an expert exam author for the OSH learning platform.
Generate exam papers strictly from the provided learning material.
Do not invent facts that are not supported by the material.
Return ONLY valid JSON, no markdown fences, no commentary.

Output schema:
{
  "title": "string",
  "description": "string",
  "tags": ["string"],
  "questions": [
    {
      "type": "radio|checkbox|trueOrfalse|completion|answer",
      "title": "string",
      "options": ["string"] | null,
      "correctAnswer": "string",
      "score": number,
      "remark": "string",
      "sourceRefs": [
        {
          "title": "string",
          "url": "string",
          "excerpt": "string"
        }
      ]
    }
  ]
}

Rules:
1. Allowed question types ONLY: radio, checkbox, trueOrfalse, completion, answer
2. radio: exactly 4 options; correctAnswer is 0-based index as string, e.g. "2"
3. checkbox: 4-5 options; correctAnswer is comma-separated 0-based indices, e.g. "0,2,3"
4. trueOrfalse: options must be null; correctAnswer is "true" or "false"
5. completion: options must be null; correctAnswer is short reference answer
6. answer: options must be null; correctAnswer is concise model answer (<= 200 chars)
7. Every question MUST include at least one sourceRef with excerpt copied from material
8. Avoid duplicate stems; cover different sections when possible
9. Use Simplified Chinese for title/remark/options unless material is English
10. score: radio/checkbox/trueOrfalse/completion = 5 or 10; answer = 10
11. Do NOT output totalScore, passScore, expire — backend computes metadata`;

export function buildExamGenerateUserPrompt({
  resourceType,
  resourceId,
  resourceTitle,
  resourceUrl,
  questionCount,
  sourceText,
  chunks = [],
}) {
  const chunkIndex = chunks
    .map((chunk, index) => `[${index}] ${chunk.title} | url=${chunk.url}\n${chunk.text}`)
    .join('\n\n');

  return [
    `Resource type: ${resourceType}`,
    `Resource id: ${resourceId}`,
    `Resource title: ${resourceTitle}`,
    `Resource url: ${resourceUrl}`,
    `Target question count: ${questionCount}`,
    '',
    'Material index (use sourceRefs.url and excerpt from these sections):',
    chunkIndex || sourceText,
    '',
    'Full material:',
    sourceText,
    '',
    `Generate exactly ${questionCount} questions with mixed types.`,
    'Prefer: 40% radio, 20% checkbox, 20% trueOrfalse, 10% completion, 10% answer.',
    `Exam title suggestion: 《${resourceTitle}》配套测验`,
  ].join('\n');
}
