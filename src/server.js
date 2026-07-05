import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateExam } from './generator.js';
import { importExamToOsh, searchExamsFromOsh, deleteExamFromOsh } from './oshClient.js';
import { examToSql } from './sqlExporter.js';
import { getConfig, loadEnv } from './env.js';
import { createDefaultResourceClient, fetchResources, loadResourceContent } from './resourceFetcher.js';
import { generateExamAuto, processResourceItem, runBatchPipeline } from './pipeline.js';

loadEnv();
const rootDir = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const publicDir = join(rootDir, 'public');
const port = getConfig().port;

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/api/health') {
      return sendJson(res, { ok: true });
    }

    if (req.method === 'POST' && req.url === '/api/generate') {
      const body = await readJson(req);
      const exam = body.useAi === false
        ? generateExam(body)
        : await generateExamAuto(body, body.ai || {});
      return sendJson(res, { exam });
    }

    if (req.method === 'GET' && req.url === '/api/bootstrap') {
      const config = getConfig();
      return sendJson(res, {
        apiBase: config.oshApiBase,
        appid: config.oshAppId,
        token: config.oshToken,
        questionCount: config.defaultQuestionCount,
      });
    }

    if (req.method === 'POST' && req.url === '/api/resources/list') {
      const body = await readJson(req);
      const types = (body.types || ['course', 'book']).filter(Boolean);
      const client = await createDefaultResourceClient(body.osh || {});
      const resources = await fetchResources(client, { types });
      return sendJson(res, {
        resources: resources.map(formatResourceRow),
        total: resources.length,
      });
    }

    if (req.method === 'GET' && req.url.startsWith('/api/resources')) {
      const url = new URL(req.url, 'http://local');
      const types = (url.searchParams.get('types') || 'course,book').split(',').filter(Boolean);
      const client = await createDefaultResourceClient();
      const resources = await fetchResources(client, { types });
      return sendJson(res, { resources });
    }

    if (req.method === 'POST' && req.url === '/api/resource/content') {
      const body = await readJson(req);
      const client = await createDefaultResourceClient(body.osh || {});
      const item = {
        kind: body.kind,
        meta: { id: body.resourceId, title: body.title || '' },
      };
      const resource = await loadResourceContent(client, item, body);
      return sendJson(res, { resource });
    }

    if (req.method === 'POST' && req.url === '/api/batch-generate') {
      const body = await readJson(req);
      const client = await createDefaultResourceClient(body.osh || {});
      const result = await runBatchPipeline({
        ...body,
        client,
        baseUrl: body.osh?.baseUrl,
        token: body.osh?.token,
        appid: body.osh?.appid,
        items: normalizeBatchItems(body.items),
      });
      return sendJson(res, result);
    }

    if (req.method === 'POST' && req.url === '/api/generate-from-resource') {
      const body = await readJson(req);
      const client = await createDefaultResourceClient(body.osh || {});
      const item = {
        kind: body.kind,
        meta: {
          id: body.resourceId,
          title: body.title || '',
          examId: body.examId || null,
        },
      };
      const result = await processResourceItem(client, item, {
        ...body,
        baseUrl: body.osh?.baseUrl,
        token: body.osh?.token,
        appid: body.osh?.appid,
      });
      return sendJson(res, result);
    }

    if (req.method === 'POST' && req.url === '/api/exam/list') {
      const body = await readJson(req);
      const result = await searchExamsFromOsh(body.search || {}, body.osh || {});
      return sendJson(res, result);
    }

    if (req.method === 'POST' && req.url === '/api/exam/withdraw') {
      const body = await readJson(req);
      if (!body.examId) {
        return sendJson(res, { error: 'examId is required' }, 400);
      }
      const result = await deleteExamFromOsh(body.examId, body.osh || {});
      return sendJson(res, result);
    }

    if (req.method === 'POST' && req.url === '/api/import') {
      const body = await readJson(req);
      const result = await importExamToOsh(body.exam, body.osh || {});
      return sendJson(res, result);
    }

    if (req.method === 'POST' && req.url === '/api/generate-and-import') {
      const body = await readJson(req);
      const exam = body.useAi === false
        ? generateExam(body)
        : await generateExamAuto(body, body.ai || {});
      const result = await importExamToOsh(exam, body.osh || {});
      return sendJson(res, { exam, importResult: result });
    }

    if (req.method === 'POST' && req.url === '/api/export-sql') {
      const body = await readJson(req);
      const exam = body.exam || generateExam(body);
      return sendJson(res, { sql: examToSql(exam), exam });
    }

    if (req.method === 'GET') {
      return serveStatic(req, res);
    }

    sendJson(res, { error: 'Not found' }, 404);
  } catch (error) {
    sendJson(res, { error: error.message || String(error) }, 500);
  }
});

server.listen(port, () => {
  console.log(`OSH Exam Generate running at http://127.0.0.1:${port}`);
});

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

function sendJson(res, data, status = 200) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

async function serveStatic(req, res) {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://local').pathname);
  const relative = urlPath === '/' ? 'index.html' : urlPath.slice(1);
  const filePath = normalize(join(publicDir, relative));
  if (!filePath.startsWith(publicDir)) {
    return sendJson(res, { error: 'Forbidden' }, 403);
  }
  try {
    const content = await readFile(filePath);
    res.writeHead(200, { 'content-type': contentType(filePath) });
    res.end(content);
  } catch {
    sendJson(res, { error: 'Not found' }, 404);
  }
}

function contentType(filePath) {
  const ext = extname(filePath);
  if (ext === '.html') return 'text/html; charset=utf-8';
  if (ext === '.js') return 'text/javascript; charset=utf-8';
  if (ext === '.css') return 'text/css; charset=utf-8';
  if (ext === '.json') return 'application/json; charset=utf-8';
  return 'application/octet-stream';
}

function formatResourceRow(item) {
  const meta = item.meta || {};
  return {
    kind: item.kind,
    id: meta.id,
    title: meta.title || '',
    intro: meta.intro || meta.desc || '',
    examId: meta.examId ?? null,
    status: meta.status ?? null,
    resourceUrl: item.kind === 'book' ? `/book/${meta.id}` : `/course/${meta.id}`,
  };
}

function normalizeBatchItems(items) {
  if (!Array.isArray(items)) return undefined;
  return items.map((item) => ({
    kind: item.kind,
    resourceId: item.resourceId ?? item.id,
    title: item.title || '',
    examId: item.examId ?? null,
  }));
}
