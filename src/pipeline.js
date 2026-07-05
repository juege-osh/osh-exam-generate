import { generateExam } from './generator.js';
import { generateExamWithDeepSeek } from './deepseekClient.js';
import { importExamToOsh } from './oshClient.js';
import {
  createDefaultResourceClient,
  fetchResources,
  loadResourceContent,
} from './resourceFetcher.js';
import { getConfig } from './env.js';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function generateExamAuto(input = {}, options = {}) {
  const useAi = options.useAi !== false && Boolean(options.apiKey || getConfig().deepseekApiKey);
  if (useAi) {
    return generateExamWithDeepSeek(input, options);
  }
  return generateExam(input);
}

export async function processResourceItem(client, item, options = {}) {
  const meta = item.meta;
  if (options.skipExisting !== false && meta.examId) {
    return {
      skipped: true,
      reason: 'already_has_exam',
      resourceType: item.kind,
      resourceId: meta.id,
      title: meta.title,
      examId: meta.examId,
    };
  }

  const resource = await loadResourceContent(client, item, options);
  if (!resource.sourceText || resource.sourceText.length < 20) {
    return {
      skipped: true,
      reason: 'insufficient_content',
      resourceType: resource.resourceType,
      resourceId: resource.resourceId,
      title: resource.title,
    };
  }

  const exam = await generateExamAuto({
    title: options.title || `《${resource.title}》配套测验`,
    description: options.description || `基于${resource.resourceType === 'book' ? '电子书' : '课程'}《${resource.title}》自动生成。`,
    sourceText: resource.sourceText,
    chunks: resource.chunks,
    questionCount: options.questionCount || getConfig().defaultQuestionCount,
    passScore: options.passScore,
    expire: options.expire,
    resourceType: resource.resourceType,
    resourceId: resource.resourceId,
    resourceTitle: resource.title,
    resourceUrl: resource.resourceUrl,
    tags: options.tags || [resource.resourceType === 'book' ? '电子书' : '课程', 'AI生成'],
  }, options);

  if (options.dryRun) {
    return {
      skipped: false,
      dryRun: true,
      resourceType: resource.resourceType,
      resourceId: resource.resourceId,
      title: resource.title,
      exam,
    };
  }

  const importResult = await importExamToOsh(exam, {
    baseUrl: options.baseUrl,
    token: options.token,
    appid: options.appid,
    fetchImpl: options.fetchImpl,
  });

  return {
    skipped: false,
    resourceType: resource.resourceType,
    resourceId: resource.resourceId,
    title: resource.title,
    exam,
    importResult,
  };
}

export async function runBatchPipeline(options = {}) {
  const client = options.client || await createDefaultResourceClient(options);
  const types = options.types || ['course', 'book'];
  const limit = options.limit == null ? Infinity : Number(options.limit);
  const delayMs = Number(options.delayMs || 1500);

  let catalog;
  if (Array.isArray(options.items) && options.items.length) {
    catalog = options.items.map((item) => ({
      kind: item.kind,
      meta: {
        id: Number(item.resourceId ?? item.id),
        title: item.title || '',
        examId: item.examId == null ? null : Number(item.examId),
      },
    }));
  } else {
    catalog = await fetchResources(client, { ...options, types });
    if (options.resourceIds) {
      catalog = catalog.filter((item) => options.resourceIds.includes(String(item.meta.id)));
    }
  }

  const results = [];
  let processed = 0;

  for (const item of catalog) {
    if (processed >= limit) break;
    try {
      const result = await processResourceItem(client, item, options);
      results.push({ ok: true, ...result });
      if (!result.skipped) processed += 1;
    } catch (error) {
      results.push({
        ok: false,
        resourceType: item.kind,
        resourceId: item.meta.id,
        title: item.meta.title,
        error: error.message || String(error),
      });
    }
    if (delayMs > 0) await sleep(delayMs);
  }

  const summary = {
    totalCatalog: catalog.length,
    attempted: results.length,
    imported: results.filter((item) => item.ok && !item.skipped && !item.dryRun && item.importResult).length,
    skipped: results.filter((item) => item.ok && item.skipped).length,
    failed: results.filter((item) => !item.ok).length,
    dryRun: Boolean(options.dryRun),
  };

  return { summary, results };
}
