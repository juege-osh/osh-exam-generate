let currentExam = null;
let jsonVisible = false;
let resourceRows = [];
let selectedResourceKeys = new Set();
let examRows = [];
let examPage = 1;
let examTotal = 0;
const examPageSize = 10;

const form = document.querySelector('#examForm');
const statusBox = document.querySelector('#status');
const connectionBadge = document.querySelector('#connectionBadge');
const emptyState = document.querySelector('#emptyState');
const summaryCards = document.querySelector('#summaryCards');
const qualityReport = document.querySelector('#qualityReport');
const questionList = document.querySelector('#questionList');
const jsonPreview = document.querySelector('#jsonPreview');
const metricQuestions = document.querySelector('#metricQuestions');
const metricScore = document.querySelector('#metricScore');
const metricExpire = document.querySelector('#metricExpire');
const resourceTableBody = document.querySelector('#resourceTableBody');
const resourceStatus = document.querySelector('#resourceStatus');
const resourceFilter = document.querySelector('#resourceFilter');
const skipExistingInput = document.querySelector('#skipExistingInput');
const selectAllResources = document.querySelector('#selectAllResources');
const examTableBody = document.querySelector('#examTableBody');
const examStatus = document.querySelector('#examStatus');
const examDetailCard = document.querySelector('#examDetailCard');
const examKeywordInput = document.querySelector('#examKeywordInput');
const examResourceFilter = document.querySelector('#examResourceFilter');
const examPagerInfo = document.querySelector('#examPagerInfo');

document.querySelector('#generateBtn').addEventListener('click', generateOnly);
document.querySelector('#importBtn').addEventListener('click', importCurrent);
document.querySelector('#generateImportBtn').addEventListener('click', generateAndImport);
document.querySelector('#exportSqlBtn').addEventListener('click', exportSql);
document.querySelector('#sampleBtn').addEventListener('click', fillSample);
document.querySelector('#clearBtn').addEventListener('click', clearSource);
document.querySelector('#jsonToggleBtn').addEventListener('click', toggleJson);
document.querySelector('#refreshResourcesBtn').addEventListener('click', loadResourceList);
document.querySelector('#batchGenerateBtn').addEventListener('click', batchGenerateSelected);
document.querySelector('#refreshExamsBtn').addEventListener('click', () => loadExamList(1));
document.querySelector('#examPrevBtn').addEventListener('click', () => loadExamList(examPage - 1));
document.querySelector('#examNextBtn').addEventListener('click', () => loadExamList(examPage + 1));
document.querySelector('#examKeywordInput').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') loadExamList(1);
});
examResourceFilter.addEventListener('change', () => loadExamList(1));
selectAllResources.addEventListener('change', toggleSelectAllVisible);
resourceFilter.addEventListener('change', renderResourceTable);

form.apiBase.addEventListener('input', updateConnectionBadge);
form.token.addEventListener('input', updateConnectionBadge);

bootstrapPage();

async function bootstrapPage() {
  try {
    const res = await fetch('/api/bootstrap');
    const data = await res.json();
    if (data.apiBase) form.apiBase.value = data.apiBase;
    if (data.appid) form.appid.value = data.appid;
    if (data.token) form.token.value = data.token;
    if (data.questionCount) form.questionCount.value = data.questionCount;
  } catch {
    // ignore bootstrap errors
  }
  updateConnectionBadge();
  renderPreview(null);
  if (form.apiBase.value.trim() && form.token.value.trim()) {
    await Promise.all([loadResourceList(), loadExamList(1)]);
  }
}

async function loadResourceList() {
  const osh = readOshConfig();
  if (!osh.baseUrl || !osh.token) {
    setResourceStatus('请先填写 API Base 和 Token。', 'error');
    return;
  }

  setResourceStatus('正在从主站拉取课程和电子书列表...', 'busy');
  try {
    const data = await postJson('/api/resources/list', {
      osh,
      types: ['course', 'book'],
    });
    resourceRows = data.resources || [];
    selectedResourceKeys.clear();
    selectAllResources.checked = false;
    renderResourceTable();
    setResourceStatus(`已加载 ${resourceRows.length} 条资源（课程 + 电子书）。`, 'success');
  } catch (error) {
    setResourceStatus(error.message, 'error');
  }
}

function renderResourceTable() {
  const filter = resourceFilter.value;
  const visibleRows = resourceRows.filter((row) => {
    if (filter === 'course') return row.kind === 'course';
    if (filter === 'book') return row.kind === 'book';
    return true;
  });

  if (!visibleRows.length) {
    resourceTableBody.innerHTML = `
      <tr class="resource-empty-row">
        <td colspan="6">暂无匹配资源。</td>
      </tr>
    `;
    return;
  }

  resourceTableBody.innerHTML = visibleRows.map((row) => {
    const key = resourceKey(row);
    const checked = selectedResourceKeys.has(key) ? 'checked' : '';
    const selectedClass = selectedResourceKeys.has(key) ? 'is-selected' : '';
    const examState = row.examId
      ? `<span class="exam-state linked">已有 #${escapeHtml(String(row.examId))}</span>`
      : '<span class="exam-state none">未生成</span>';
    const typeLabel = row.kind === 'book' ? '电子书' : '课程';
    const typeClass = row.kind === 'book' ? 'book' : 'course';

    return `
      <tr class="${selectedClass}" data-key="${escapeHtml(key)}">
        <td class="col-check">
          <input type="checkbox" data-select-resource="${escapeHtml(key)}" ${checked} />
        </td>
        <td><span class="type-badge ${typeClass}">${typeLabel}</span></td>
        <td>${escapeHtml(String(row.id))}</td>
        <td>
          <strong>${escapeHtml(row.title || '未命名')}</strong>
          ${row.intro ? `<div class="row-intro">${escapeHtml(limitText(row.intro, 80))}</div>` : ''}
        </td>
        <td>${examState}</td>
        <td class="col-actions">
          <div class="row-actions">
            <button class="ghost-action" type="button" data-action="preview" data-key="${escapeHtml(key)}">预览内容</button>
            <button class="ghost-action" type="button" data-action="generate" data-key="${escapeHtml(key)}">生成预览</button>
            <button class="secondary-action" type="button" data-action="import" data-key="${escapeHtml(key)}">生成并导入</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  resourceTableBody.querySelectorAll('[data-select-resource]').forEach((input) => {
    input.addEventListener('change', (event) => {
      const key = event.target.getAttribute('data-select-resource');
      if (event.target.checked) selectedResourceKeys.add(key);
      else selectedResourceKeys.delete(key);
      const rowEl = event.target.closest('tr');
      if (rowEl) rowEl.classList.toggle('is-selected', event.target.checked);
      syncSelectAllState();
    });
  });

  resourceTableBody.querySelectorAll('[data-action]').forEach((button) => {
    button.addEventListener('click', async (event) => {
      const key = event.currentTarget.getAttribute('data-key');
      const action = event.currentTarget.getAttribute('data-action');
      const row = findResourceByKey(key);
      if (!row) return;
      if (action === 'preview') await previewResourceContent(row);
      if (action === 'generate') await generateFromResource(row, false);
      if (action === 'import') await generateFromResource(row, true);
    });
  });

  syncSelectAllState();
}

function toggleSelectAllVisible() {
  const visibleRows = getVisibleRows();
  if (selectAllResources.checked) {
    visibleRows.forEach((row) => selectedResourceKeys.add(resourceKey(row)));
  } else {
    visibleRows.forEach((row) => selectedResourceKeys.delete(resourceKey(row)));
  }
  renderResourceTable();
}

function syncSelectAllState() {
  const visibleRows = getVisibleRows();
  if (!visibleRows.length) {
    selectAllResources.checked = false;
    selectAllResources.indeterminate = false;
    return;
  }
  const selectedCount = visibleRows.filter((row) => selectedResourceKeys.has(resourceKey(row))).length;
  selectAllResources.checked = selectedCount === visibleRows.length;
  selectAllResources.indeterminate = selectedCount > 0 && selectedCount < visibleRows.length;
}

function getVisibleRows() {
  const filter = resourceFilter.value;
  return resourceRows.filter((row) => {
    if (filter === 'course') return row.kind === 'course';
    if (filter === 'book') return row.kind === 'book';
    return true;
  });
}

async function batchGenerateSelected() {
  const selected = getVisibleRows().filter((row) => selectedResourceKeys.has(resourceKey(row)));
  if (!selected.length) {
    setResourceStatus('请先勾选要批量生成的资源。', 'error');
    return;
  }

  const osh = readOshConfig();
  const payload = readForm();
  setResourceStatus(`正在批量处理 ${selected.length} 条资源，请稍候...`, 'busy');
  setStatus(`批量生成中（${selected.length} 条）...`);

  try {
    const data = await postJson('/api/batch-generate', {
      items: selected.map((row) => ({
        kind: row.kind,
        resourceId: row.id,
        title: row.title,
        examId: row.examId,
      })),
      questionCount: payload.questionCount,
      expire: payload.expire,
      passScore: payload.passScore,
      skipExisting: skipExistingInput.checked,
      osh,
    });

    applyBatchResults(data.results || []);
    const summary = data.summary || {};
    setResourceStatus(
      `批量完成：成功导入 ${summary.imported || 0}，跳过 ${summary.skipped || 0}，失败 ${summary.failed || 0}。`,
      summary.failed ? 'error' : 'success',
    );
    setStatus(`批量完成：导入 ${summary.imported || 0} 份试卷。`, summary.failed ? 'error' : 'success');

    const lastImported = (data.results || []).find((item) => item.ok && item.exam);
    if (lastImported?.exam) renderPreview(lastImported.exam);
    await Promise.all([loadResourceList(), loadExamList(1)]);
  } catch (error) {
    setResourceStatus(error.message, 'error');
  }
}

function applyBatchResults(results) {
  for (const result of results) {
    if (!result.ok || !result.importResult?.examId) continue;
    const row = resourceRows.find((item) => item.kind === result.resourceType && Number(item.id) === Number(result.resourceId));
    if (row) row.examId = result.importResult.examId;
  }
}

async function loadExamList(page = 1) {
  const osh = readOshConfig();
  if (!osh.baseUrl || !osh.token) {
    setExamStatus('请先填写 API Base 和 Token。', 'error');
    return;
  }

  const nextPage = Math.max(1, Number(page) || 1);
  setExamStatus('正在加载考试列表...', 'busy');
  try {
    const data = await postJson('/api/exam/list', {
      osh,
      search: {
        pageNum: nextPage,
        pageSize: examPageSize,
        keyword: examKeywordInput.value.trim() || undefined,
        resourceType: examResourceFilter.value || undefined,
      },
    });
    examRows = data.rows || [];
    examPage = data.pageNum || nextPage;
    examTotal = data.total || 0;
    renderExamTable();
    const totalPages = Math.max(1, Math.ceil(examTotal / examPageSize));
    examPagerInfo.textContent = `第 ${examPage} / ${totalPages} 页，共 ${examTotal} 份`;
    document.querySelector('#examPrevBtn').disabled = examPage <= 1;
    document.querySelector('#examNextBtn').disabled = examPage >= totalPages;
    setExamStatus(`已加载 ${examRows.length} 份试卷。`, 'success');
  } catch (error) {
    setExamStatus(error.message, 'error');
  }
}

function renderExamTable() {
  if (!examRows.length) {
    examTableBody.innerHTML = `
      <tr class="resource-empty-row">
        <td colspan="7">暂无匹配试卷。</td>
      </tr>
    `;
    return;
  }

  examTableBody.innerHTML = examRows.map((row) => {
    const resourceLabel = formatResourceLabel(row.resourceType, row.resourceId);
    const statusLabel = Number(row.status) === 1
      ? '<span class="status-pill on">启用</span>'
      : '<span class="status-pill off">停用</span>';
    return `
      <tr data-exam-id="${escapeHtml(String(row.id))}">
        <td>${escapeHtml(String(row.id))}</td>
        <td><strong>${escapeHtml(row.title || '未命名')}</strong></td>
        <td>${escapeHtml(resourceLabel)}</td>
        <td>${escapeHtml(String(row.questionCount ?? 0))}</td>
        <td>${escapeHtml(String(row.totalScore ?? '--'))}</td>
        <td>${statusLabel}</td>
        <td class="col-actions">
          <div class="row-actions">
            <button class="ghost-action" type="button" data-exam-action="view" data-exam-id="${escapeHtml(String(row.id))}">查看</button>
            <a class="ghost-action link-btn" href="${escapeHtml(buildMainSiteExamUrl(row.id))}" target="_blank" rel="noopener">主站打开</a>
            <button class="danger-action" type="button" data-exam-action="withdraw" data-exam-id="${escapeHtml(String(row.id))}">撤回</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  examTableBody.querySelectorAll('[data-exam-action]').forEach((button) => {
    button.addEventListener('click', async (event) => {
      const examId = event.currentTarget.getAttribute('data-exam-id');
      const action = event.currentTarget.getAttribute('data-exam-action');
      const row = examRows.find((item) => String(item.id) === String(examId));
      if (!row) return;
      if (action === 'view') viewExamDetail(row);
      if (action === 'withdraw') await withdrawExam(row);
    });
  });
}

function viewExamDetail(row) {
  examDetailCard.classList.remove('hidden');
  examDetailCard.innerHTML = `
    <strong>试卷详情</strong><br />
    标题：${escapeHtml(row.title || '')}<br />
    考试 ID：${escapeHtml(String(row.id))}<br />
    关联资源：${escapeHtml(formatResourceLabel(row.resourceType, row.resourceId))}<br />
    题量：${escapeHtml(String(row.questionCount ?? 0))} · 总分：${escapeHtml(String(row.totalScore ?? '--'))} · 及格：${escapeHtml(String(row.passScore ?? '--'))} · 时长：${escapeHtml(String(row.expire ?? '--'))} 分钟<br />
    标签：${escapeHtml((row.tags || []).join('、') || '无')}<br />
    说明：${escapeHtml(row.description || '无')}
  `;
  setExamStatus(`已选中试卷 #${row.id}。`, 'success');
}

async function withdrawExam(row) {
  const confirmed = window.confirm(`确认撤回并删除试卷《${row.title}》吗？\n考试 ID：${row.id}\n此操作会删除主站考试模块中的该试卷。`);
  if (!confirmed) return;

  const osh = readOshConfig();
  setExamStatus(`正在撤回试卷 #${row.id}...`, 'busy');
  try {
    await postJson('/api/exam/withdraw', {
      examId: row.id,
      osh,
    });
    clearResourceExamLink(row);
    setExamStatus(`已撤回试卷 #${row.id}《${row.title}》。`, 'success');
    setStatus(`撤回成功：考试 ID ${row.id} 已删除。`, 'success');
    examDetailCard.classList.add('hidden');
    await Promise.all([loadExamList(examPage), loadResourceList()]);
  } catch (error) {
    setExamStatus(error.message, 'error');
  }
}

function clearResourceExamLink(examRow) {
  if (!examRow.resourceType || !examRow.resourceId) return;
  const row = resourceRows.find((item) => {
    if (examRow.resourceType === 'book') return item.kind === 'book' && Number(item.id) === Number(examRow.resourceId);
    if (examRow.resourceType === 'course') return item.kind === 'course' && Number(item.id) === Number(examRow.resourceId);
    return false;
  });
  if (row && String(row.examId) === String(examRow.id)) {
    row.examId = null;
    renderResourceTable();
  }
}

function formatResourceLabel(resourceType, resourceId) {
  if (!resourceType || !resourceId) return '未关联';
  const typeLabel = resourceType === 'book' ? '电子书' : resourceType === 'course' ? '课程' : resourceType;
  return `${typeLabel} #${resourceId}`;
}

function buildMainSiteExamUrl(examId) {
  const base = form.apiBase.value.trim().replace(/\/pc\/?$/, '');
  return `${base}/paper_test/${examId}`;
}

function setExamStatus(message, tone = 'info') {
  examStatus.classList.toggle('error', tone === 'error');
  examStatus.classList.toggle('success', tone === 'success');
  examStatus.classList.toggle('busy', tone === 'busy');
  examStatus.textContent = message;
}

async function generateFromResource(row, importAfter) {
  const osh = readOshConfig();
  const payload = readForm();
  setResourceStatus(`正在处理《${row.title}》...`, 'busy');
  setStatus(importAfter ? `正在生成并导入《${row.title}》...` : `正在生成《${row.title}》...`);

  try {
    const data = await postJson('/api/generate-from-resource', {
      kind: row.kind,
      resourceId: row.id,
      title: row.title,
      examId: row.examId,
      questionCount: payload.questionCount,
      expire: payload.expire,
      passScore: payload.passScore,
      skipExisting: skipExistingInput.checked,
      dryRun: !importAfter,
      osh,
    });

    if (data.skipped) {
      setResourceStatus(`已跳过《${row.title}》：${data.reason}`, 'error');
      setStatus(`已跳过：${data.reason}`, 'error');
      return;
    }

    currentExam = data.exam;
    renderPreview(currentExam);

    if (importAfter && data.importResult) {
      row.examId = data.importResult.examId;
      renderResourceTable();
      setResourceStatus(`《${row.title}》导入成功，考试 ID ${data.importResult.examId}。`, 'success');
      setStatus(`导入完成：考试 ID ${data.importResult.examId}，题目 ${data.importResult.questionCount} 道。`, 'success');
      await loadExamList(1);
    } else {
      setResourceStatus(`《${row.title}》已生成预览。`, 'success');
      setStatus(`已生成 ${currentExam.questions.length} 道题，总分 ${currentExam.totalScore}。`, 'success');
    }
  } catch (error) {
    setResourceStatus(error.message, 'error');
  }
}

async function previewResourceContent(row) {
  const osh = readOshConfig();
  setResourceStatus(`正在读取《${row.title}》内容...`, 'busy');
  try {
    const data = await postJson('/api/resource/content', {
      kind: row.kind,
      resourceId: row.id,
      title: row.title,
      osh,
    });
    form.sourceText.value = data.resource?.sourceText || '';
    form.title.value = `《${row.title}》配套测验`;
    form.resourceType.value = row.kind === 'book' ? 'book' : 'course';
    form.resourceId.value = row.id;
    form.resourceUrl.value = row.resourceUrl || '';
    setResourceStatus(`已载入《${row.title}》内容，可在下方手动编辑后生成。`, 'success');
    setStatus('资源内容已填入左侧生成区。');
  } catch (error) {
    setResourceStatus(error.message, 'error');
  }
}

async function generateOnly() {
  setStatus('正在生成试卷...');
  const payload = readForm();
  const data = await postJson('/api/generate', payload);
  currentExam = data.exam;
  renderPreview(currentExam);
  setStatus(`已生成 ${currentExam.questions.length} 道题，总分 ${currentExam.totalScore}。`, 'success');
}

async function importCurrent() {
  if (!currentExam) {
    await generateOnly();
  }
  setStatus('正在导入主项目考试模块...');
  const formData = readForm();
  const result = await postJson('/api/import', {
    exam: currentExam,
    osh: readOshConfig(formData),
  });
  setStatus(`导入完成：考试 ID ${result.examId}，题目 ${result.questionCount} 道。`, 'success');
  await loadExamList(1);
}

async function generateAndImport() {
  setStatus('正在生成并导入...');
  const payload = readForm();
  const data = await postJson('/api/generate-and-import', {
    ...payload,
    osh: readOshConfig(payload),
  });
  currentExam = data.exam;
  renderPreview(currentExam);
  setStatus(`导入完成：考试 ID ${data.importResult.examId}，题目 ${data.importResult.questionCount} 道。`, 'success');
  await loadExamList(1);
}

async function exportSql() {
  if (!currentExam) {
    await generateOnly();
  }
  setStatus('正在导出 SQL...');
  const payload = readForm();
  const data = await postJson('/api/export-sql', { exam: currentExam, ...payload });
  const blob = new Blob([data.sql], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${sanitizeFilename(currentExam.title)}.sql`;
  link.click();
  URL.revokeObjectURL(url);
  setStatus('SQL 已下载，可在 MySQL 中执行。', 'success');
}

function readForm() {
  const data = Object.fromEntries(new FormData(form).entries());
  return {
    apiBase: data.apiBase,
    appid: data.appid,
    token: data.token,
    title: data.title,
    questionCount: Number(data.questionCount || 10),
    expire: Number(data.expire || 60),
    passScore: Number(data.passScore || 60),
    resourceType: data.resourceType || null,
    resourceId: data.resourceId || null,
    resourceTitle: data.title,
    resourceUrl: data.resourceUrl || '',
    tags: data.tags || '',
    sourceText: data.sourceText || '',
  };
}

function readOshConfig(source = readForm()) {
  return {
    baseUrl: source.apiBase,
    token: source.token,
    appid: source.appid,
  };
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok || data.error) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

function renderPreview(exam) {
  currentExam = exam;
  if (!exam) {
    emptyState.classList.remove('hidden');
    summaryCards.classList.add('hidden');
    qualityReport.classList.add('hidden');
    questionList.innerHTML = '';
    jsonPreview.textContent = '{}';
    metricQuestions.textContent = '0';
    metricScore.textContent = '0';
    metricExpire.textContent = '--';
    return;
  }

  emptyState.classList.add('hidden');
  summaryCards.classList.remove('hidden');
  metricQuestions.textContent = exam.questions.length;
  metricScore.textContent = exam.totalScore;
  metricExpire.textContent = exam.expire;

  summaryCards.innerHTML = [
    summaryCard(exam.questions.length, '题目数量'),
    summaryCard(exam.totalScore, '试卷总分'),
    summaryCard(exam.passScore, '及格分'),
  ].join('');

  if (exam.qualityReport) {
    qualityReport.classList.remove('hidden');
    qualityReport.innerHTML = renderQualityReport(exam.qualityReport);
  } else {
    qualityReport.classList.add('hidden');
  }

  questionList.innerHTML = exam.questions.map(renderQuestion).join('');
  jsonPreview.textContent = JSON.stringify(exam, null, 2);
  jsonPreview.classList.toggle('hidden', !jsonVisible);
}

function renderQuestion(question, index) {
  const options = Array.isArray(question.options)
    ? `<ul class="option-list">${question.options.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
    : '';
  const refs = Array.isArray(question.sourceRefs) && question.sourceRefs.length
    ? `<aside class="question-refs">
        <div class="refs-label">资料链接</div>
        ${question.sourceRefs.map(renderSourceRef).join('')}
      </aside>`
    : '';
  return `
    <article class="question-card">
      <div class="question-body">
        <div class="question-main">
          <div class="question-topline">
            <span class="question-type">${typeLabel(question.type)}</span>
            <span class="question-score">${question.score} 分</span>
          </div>
          <div class="question-title">${index + 1}. ${escapeHtml(question.title)}</div>
          ${options}
          <div class="answer-line">答案：${escapeHtml(String(question.correctAnswer ?? ''))}</div>
        </div>
        ${refs}
      </div>
    </article>
  `;
}

function renderSourceRef(ref) {
  const title = escapeHtml(ref.title || '来源资料');
  const excerpt = ref.excerpt ? `<p class="ref-excerpt">${escapeHtml(ref.excerpt)}</p>` : '';
  const link = ref.url
    ? `<a class="ref-link" href="${escapeHtml(ref.url)}" target="_blank" rel="noopener">打开资料</a>`
    : '';
  return `<div class="ref-card"><strong>${title}</strong>${excerpt}${link}</div>`;
}

function sanitizeFilename(name) {
  return String(name || 'exam').replace(/[^\w\u4e00-\u9fa5-]+/g, '_').slice(0, 64);
}

function summaryCard(value, label) {
  return `<div class="summary-card"><strong>${escapeHtml(String(value))}</strong><span>${label}</span></div>`;
}

function renderQualityReport(report) {
  const tone = report.readyToImport ? 'quality-ok' : 'quality-bad';
  const issues = (report.issues || [])
    .map((item) => `<li class="${item.level}">${escapeHtml(item.message)}</li>`)
    .join('');
  return `
    <div class="quality-card ${tone}">
      <div class="quality-head">
        <strong>质量报告</strong>
        <span>评分 ${report.score}/100 · 材料覆盖 ${report.coveragePercent}%</span>
      </div>
      <ul class="quality-issues">${issues || '<li class="ok">未发现阻断性问题</li>'}</ul>
      <p class="quality-foot">${report.readyToImport ? '可导入（建议仍人工抽检）' : '存在阻断项，请修正后再导入'}</p>
    </div>
  `;
}

function setStatus(message, tone = 'info') {
  statusBox.classList.toggle('error', tone === 'error');
  statusBox.classList.toggle('success', tone === 'success');
  statusBox.querySelector('span:last-child').textContent = message;
}

function setResourceStatus(message, tone = 'info') {
  resourceStatus.classList.toggle('error', tone === 'error');
  resourceStatus.classList.toggle('success', tone === 'success');
  resourceStatus.classList.toggle('busy', tone === 'busy');
  resourceStatus.textContent = message;
}

function updateConnectionBadge() {
  const base = form.apiBase.value.trim();
  const token = form.token.value.trim();
  if (base && token) {
    connectionBadge.textContent = '已配置';
    connectionBadge.style.color = '#166534';
    connectionBadge.style.borderColor = '#bbf7d0';
    connectionBadge.style.background = '#f0fdf4';
  } else if (base) {
    connectionBadge.textContent = '缺 Token';
    connectionBadge.style.color = '#92400e';
    connectionBadge.style.borderColor = '#fed7aa';
    connectionBadge.style.background = '#fffbeb';
  } else {
    connectionBadge.textContent = '未连接';
    connectionBadge.style.color = '#475467';
    connectionBadge.style.borderColor = '#ccd4df';
    connectionBadge.style.background = 'rgba(255, 255, 255, 0.78)';
  }
}

function fillSample() {
  form.sourceText.value = [
    '第一章 Java 基础：理解类、对象、方法、变量以及 JVM 执行字节码的基本流程。',
    '第二章 面向对象：掌握封装、继承、多态和接口的使用场景，能够判断不同设计方式的优缺点。',
    '第三章 集合框架：理解 List、Set、Map 的差异，掌握常见遍历方式和性能注意事项。',
    '第四章 异常处理：区分受检异常和运行时异常，能够设计清晰的异常处理边界。',
    '第五章 Spring Boot 入门：理解自动配置、控制器、服务层和数据访问层的协作方式。',
  ].join('\n');
  setStatus('示例内容已填入。');
}

function clearSource() {
  form.sourceText.value = '';
  renderPreview(null);
  setStatus('等待输入。');
}

function toggleJson() {
  jsonVisible = !jsonVisible;
  jsonPreview.classList.toggle('hidden', !jsonVisible);
}

function resourceKey(row) {
  return `${row.kind}:${row.id}`;
}

function findResourceByKey(key) {
  return resourceRows.find((row) => resourceKey(row) === key);
}

function limitText(text, max) {
  const value = String(text || '');
  return value.length <= max ? value : `${value.slice(0, max)}...`;
}

function typeLabel(type) {
  return {
    radio: '单选',
    checkbox: '多选',
    trueOrfalse: '判断',
    completion: '填空',
    answer: '简答',
  }[type] || type;
}

function escapeHtml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}
