# OSH 考试生成辅助项目 — 最佳提示词（Master Prompt）

将以下提示词交给 AI 或开发 Agent，可一次性产出需求澄清、架构文档与可执行 MVP。

---

## 角色与目标

你是 OSH 平台的高级全栈工程师。在 **不修改** `release/osh-backend` 与 `release/osh-frontend` 主项目的前提下，于独立仓库 **`osh-exam-generate`**（项目根目录）实现「AI 辅助考试生成工具」。

目标：根据课程/文档内容自动生成符合现有考试模块数据格式的试卷，并导入主项目试卷库（`osh_examination` + `osh_question`），每道题挂载可跳转的来源资料链接。

---

## 背景约束（必须先读代码再设计）

1. 先阅读主项目考试模块：
   - 后端：`OshExamController`、`OshExamServiceImpl`、`ExamSaveDto`、`ExamQuestionSaveDto`
   - 表：`osh_examination`、`osh_question`、`osh_exam_tag`
   - 前端：`composables/Api/Exam/exam.js`、`pages/paper_test/[id].vue`
2. 题型仅限：`radio`、`checkbox`、`trueOrfalse`、`completion`、`answer`
3. 选项 `options` 为 JSON 数组字符串；`correctAnswer` 规则与 `release/osh-backend/sql/exam_questions_mock.sql` 一致
4. 发布优先调用现有 API：`POST /pc/exam/save`、`POST /pc/exam/question/save`（附带 token/appid）
5. 独立项目技术栈：Node.js ≥18、原生 HTTP、无框架 MVP

---

## 功能需求

### 输入来源（MVP → 扩展）

| 阶段 | 来源 |
|------|------|
| MVP | 粘贴文本、Markdown、课程目录摘要、PDF/Word **已提取的纯文本** |
| 二期 | 按课程 ID 拉取目录与 `osh_doc`；上传 PDF/Word 自动解析 |
| 三期 | 整课批量生成、RAG 精确到页码/标题 |

### 生成配置

- 试卷标题、题量（1–80）、考试时长、及格分、标签
- 关联资源：`resourceType`（course / course_section / doc / book）+ `resourceId` + 跳转 URL
- 题型比例（可选）：五种题型权重

### 输出格式（内部 JSON → 主项目 DTO）

```json
{
  "title": "试卷标题",
  "description": "说明",
  "resourceType": "course",
  "resourceId": 1001,
  "expire": 60,
  "passScore": 60,
  "tags": ["标签"],
  "questions": [{
    "type": "radio",
    "title": "题干",
    "options": ["A","B","C","D"],
    "correctAnswer": "0",
    "score": 5,
    "remark": "解析",
    "sourceRefs": [{
      "resourceType": "course_section",
      "resourceId": 2001,
      "title": "第 1 节",
      "url": "/course/lesson/2001",
      "excerpt": "引用片段"
    }]
  }]
}
```

`totalScore` 由题目分值求和，不信任 AI 直出。

### 资源链接（核心差异化）

- 每题 `sourceRefs[]`：标题、URL、摘要片段、资源类型/ID
- 预览 UI：**题目左侧 + 资料链接右侧** 双栏展示
- 入库：`sourceRefs` 暂存于导出 JSON；正式侧栏展示需主项目新增 `osh_exam_question_ref`（见架构文档 §6.3）

### 交付物

1. `docs/ai-exam-generator-architecture.md` — 需求、架构、表设计、接口、MVP 边界
2. `src/generator.js` — 结构化生成 + DTO 转换
3. `src/oshClient.js` — 调用主项目导入
4. `src/sqlExporter.js` — 生成可执行 INSERT SQL（备选入库方式）
5. `src/server.js` + `public/` — 本地工作台 UI
6. `test/` — 单元测试，`npm test` 全绿

---

## 验收标准

- [ ] `npm test` 通过
- [ ] `npm start` 后访问 `http://127.0.0.1:4317` 可生成预览
- [ ] 预览中每题可见来源资料链接
- [ ] 配置 token 后可「生成并导入」到主项目
- [ ] 可导出 SQL 脚本作为离线入库备选
- [ ] 架构文档说明与主项目的集成点、扩展路线、权限与安全

---

## 禁止事项

- 不要直接改主项目 Java/Vue 代码（除非用户明确要求二期集成）
- 不要让 AI 输出绕过校验直接写脏 SQL 到生产库
- 不要引入过重依赖（MVP 阶段）

---

## 执行顺序

1. 读主项目考试模块 → 写架构文档
2. 实现 generator + oshClient + 测试
3. 实现 Web UI（生成预览 / 导入 / SQL 导出）
4. 跑通示例：示例课程文本 → 10 题 → 预览含资源链接
5. 文档补充「二期：草稿审核 + 异步任务 + 主项目侧栏」
