import { createOshClient } from './oshApiClient.js';
import { getConfig } from './env.js';

export async function listAllCourses(client, options = {}) {
  const pageSize = options.pageSize || 50;
  const includeUnpublished = options.includeUnpublished !== false;
  const rows = [];
  let pageNum = 1;
  let total = Infinity;

  while (rows.length < total) {
    const data = await client.post('/course/search', {
      pageNum,
      pageSize,
      includeUnpublished,
    });
    const batch = data?.rows || [];
    total = Number(data?.total ?? batch.length);
    rows.push(...batch);
    if (!batch.length) break;
    pageNum += 1;
  }
  return rows.map(normalizeCourseItem);
}

export async function listAllBooks(client, options = {}) {
  const pageSize = options.pageSize || 50;
  const rows = [];
  let pageNum = 1;
  let total = Infinity;

  while (rows.length < total) {
    const data = await client.post('/book/search', { pageNum, pageSize });
    const batch = data?.rows || [];
    total = Number(data?.total ?? batch.length);
    rows.push(...batch);
    if (!batch.length) break;
    pageNum += 1;
  }
  return rows.map(normalizeBookItem);
}

export async function fetchCourseResource(client, course, options = {}) {
  const courseId = Number(course.id);
  const outline = await client.get(`/course/section/outline/${courseId}`);
  const sections = flattenSections(outline || []);
  const maxSections = options.maxSections || 20;
  const chunks = [];

  for (const section of sections.slice(0, maxSections)) {
    let text = cleanText(section.textContent);
    if (!text) {
      try {
        text = cleanText(await client.get(`/course/section/content/${courseId}/${section.id}`));
      } catch {
        text = '';
      }
    }
    if (!text && options.useEditContent) {
      try {
        text = cleanText(await client.get(`/course/section/editContent/${courseId}/${section.id}`));
      } catch {
        text = '';
      }
    }
    const title = cleanText(section.title) || `Section ${section.id}`;
    if (!text) text = title;
    chunks.push({
      sectionId: Number(section.id),
      title,
      text,
      url: `/course/${courseId}?section=${section.id}`,
    });
  }

  const sourceText = buildSourceDocument({
    title: course.title,
    intro: course.intro,
    chunks,
    maxChars: options.maxSourceChars || getConfig().maxSourceChars,
  });

  return {
    resourceType: 'course',
    resourceId: courseId,
    title: course.title,
    intro: course.intro || '',
    resourceUrl: `/course/${courseId}`,
    sourceText,
    chunks,
    sectionCount: sections.length,
  };
}

export async function fetchBookResource(client, book, options = {}) {
  const bookId = Number(book.id);
  const menuData = await client.get('/book/menus', { id: bookId });
  const menus = menuData?.menus || [];
  const maxChapters = options.maxChapters || 20;
  const chunks = [];

  for (const menu of menus.slice(0, maxChapters)) {
    const chapterId = Number(menu.id);
    let title = cleanText(menu.title) || `Chapter ${chapterId}`;
    let text = cleanText(menu.content);
    if (!text) {
      try {
        const detail = await client.get('/book/detail', { book_id: bookId, id: chapterId });
        title = cleanText(detail?.title) || title;
        text = cleanText(detail?.content);
      } catch {
        text = '';
      }
    }
    if (!text) text = title;
    chunks.push({
      sectionId: chapterId,
      title,
      text,
      url: `/book/${bookId}?chapter=${chapterId}`,
    });
  }

  const sourceText = buildSourceDocument({
    title: book.title,
    intro: book.desc || menuData?.detail?.title || '',
    chunks,
    maxChars: options.maxSourceChars || getConfig().maxSourceChars,
  });

  return {
    resourceType: 'book',
    resourceId: bookId,
    title: book.title,
    intro: book.desc || '',
    resourceUrl: `/book/${bookId}`,
    sourceText,
    chunks,
    sectionCount: menus.length,
  };
}

export async function fetchResources(client, options = {}) {
  const types = options.types || ['course', 'book'];
  const resources = [];
  if (types.includes('course')) {
    const courses = await listAllCourses(client, options);
    for (const course of courses) {
      resources.push({ kind: 'course', meta: course });
    }
  }
  if (types.includes('book')) {
    const books = await listAllBooks(client, options);
    for (const book of books) {
      resources.push({ kind: 'book', meta: book });
    }
  }
  return resources;
}

export async function loadResourceContent(client, item, options = {}) {
  if (item.kind === 'course') {
    return fetchCourseResource(client, item.meta, options);
  }
  if (item.kind === 'book') {
    return fetchBookResource(client, item.meta, options);
  }
  throw new Error(`Unknown resource kind: ${item.kind}`);
}

function normalizeCourseItem(row) {
  return {
    id: Number(row.id),
    title: cleanText(row.title),
    intro: cleanText(row.intro),
    examId: row.examId == null ? null : Number(row.examId),
    status: row.status,
  };
}

function normalizeBookItem(row) {
  return {
    id: Number(row.id),
    title: cleanText(row.title),
    desc: cleanText(row.desc),
    examId: row.examId == null ? null : Number(row.examId),
    status: row.status,
  };
}

function flattenSections(nodes, parentTitle = '') {
  const result = [];
  for (const node of nodes || []) {
    const title = [parentTitle, cleanText(node.title)].filter(Boolean).join(' / ');
    const children = Array.isArray(node.children) ? node.children : [];
    if (children.length) {
      result.push(...flattenSections(children, title));
    } else {
      result.push({ ...node, title });
    }
  }
  return result;
}

function buildSourceDocument({ title, intro, chunks, maxChars }) {
  const parts = [`# ${title}`];
  if (intro) parts.push(intro);
  for (const chunk of chunks) {
    parts.push(`\n## ${chunk.title}\n${chunk.text}`);
  }
  let text = parts.join('\n').trim();
  if (text.length > maxChars) {
    text = `${text.slice(0, maxChars)}\n\n[内容已截断]`;
  }
  return text;
}

function cleanText(value) {
  if (value == null) return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

export async function createDefaultResourceClient(options = {}) {
  return createOshClient(options);
}
