#!/usr/bin/env node
import { loadEnv } from '../src/env.js';
import { createDefaultResourceClient } from '../src/resourceFetcher.js';
import { processResourceItem } from '../src/pipeline.js';

loadEnv();

const kind = process.argv[2] || 'course';
const resourceId = Number(process.argv[3] || 1);
const title = process.argv[4] || `Resource ${resourceId}`;

const client = await createDefaultResourceClient();
const result = await processResourceItem(client, {
  kind,
  meta: { id: resourceId, title, examId: null },
}, {
  questionCount: 5,
  skipExisting: false,
  dryRun: false,
});

console.log(JSON.stringify({
  ok: true,
  resourceType: result.resourceType,
  resourceId: result.resourceId,
  title: result.title,
  examId: result.importResult?.examId,
  questionCount: result.importResult?.questionCount,
  qualityScore: result.exam?.qualityReport?.score,
  readyToImport: result.exam?.qualityReport?.readyToImport,
}, null, 2));
