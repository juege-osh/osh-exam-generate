# AI 辅助考试生成项目架构文档

> 项目根目录：`osh-exam-generate`（独立辅助工具，不侵入主项目代码）

## 1. 需求总览

| 维度 | 说明 |
|------|------|
| 定位 | 现有考试模块的上游「内容 → 试卷」生产线，非替代考试系统 |
| 输入 | 课程目录、课程文档、Markdown、PDF/Word 提取文本 |
| 输出 | 符合 `osh_examination` / `osh_question` 的试卷，经 API 或 SQL 入库 |
| 差异化 | 每题挂载 `sourceRefs` 资料链接，预览与作答侧栏展示 |
| 约束 | MVP 在独立 Node 项目完成；发布走主项目已有 `/pc/exam/save` 接口 |

完整 Agent 提示词见 [`docs/PROMPT.md`](./PROMPT.md)。

产品需求（用户视角）见 [`docs/product-requirements.md`](./docs/product-requirements.md)。

## 2. 需求理解与必要扩展

当前需求不是重新做一个考试系统，而是在现有考试模块上增加一个“生成入口 + 草稿审核 + 入库发布”的辅助能力。生成来源可以是课程目录、课程文档、独立 Markdown/PDF/Word/文本文件，最终产物仍然进入现有试卷库，供 `/paper` 列表和 `/paper_test/{id}` 作答页复用。

必要扩展有三类：

- 生成任务层：记录输入来源、生成参数、任务状态、失败原因、模型输出和审计信息，避免长耗时 AI 调用阻塞普通接口。
- 试卷草稿层：AI 结果先保存为可编辑草稿，管理员确认后再调用现有考试服务创建 `osh_examination` 和 `osh_question`。
- 资源引用层：题目或试卷需要挂载来源链接，建议支持课程、课程小节、通用文档、文档片段、上传文件和外部 URL。

## 3. 现有项目接入点

已读到的关键现状：

- 后端考试入口：`release/osh-backend/backstage-system/src/main/java/com/backstage/system/controller/exam/OshExamController.java`
- 后端考试服务：`release/osh-backend/backstage-system/src/main/java/com/backstage/system/service/impl/exam/OshExamServiceImpl.java`
- 试卷保存 DTO：`ExamSaveDto`
- 题目保存 DTO：`ExamQuestionSaveDto`
- 试卷表：`osh_examination`
- 题目表：`osh_question`
- 考试标签：`osh_exam_tag`、`osh_exam_tag_rel`
- 通用文档表：`osh_doc`、`osh_doc_ref`
- 前端考试 API：`release/osh-frontend/composables/Api/Exam/exam.js`
- 前端考试作答页：`release/osh-frontend/pages/paper_test/[id].vue`
- 前端考试管理弹窗：`release/osh-frontend/components/Exam/ExamEditModal.vue`

现有 `OshExamServiceImpl.saveExam` 已处理试卷主信息、资源类型/ID、标签；`saveExamQuestion` 已处理题型校验、选项 JSON 校验和题目统计回写。因此生成模块发布阶段应调用这些服务，而不是手写 SQL 直接插入。

## 4. 推荐架构

推荐采用“异步生成任务 + 草稿确认 + 复用考试服务发布”的架构。

```mermaid
flowchart LR
    A["管理员选择课程/文档/上传文件"] --> B["创建生成任务"]
    B --> C["内容抽取与切片"]
    C --> D["AI 生成结构化试卷 JSON"]
    D --> E["规则校验与质量检查"]
    E --> F["保存试卷草稿"]
    F --> G["前端预览与人工编辑"]
    G --> H["确认发布"]
    H --> I["调用 saveExam 创建 osh_examination"]
    I --> J["调用 saveExamQuestion 批量写 osh_question"]
    J --> K["写入题目资源引用"]
    K --> L["现有考试列表/作答页展示"]
```

不建议让 AI 结果直接插入 `osh_question`，原因是：

- AI 输出可能字段缺失、答案格式错误、选项不是合法 JSON。
- 题目难度、分值、来源引用和答案解释需要人工校验。
- 直接发布会绕过现有服务中的校验、标签处理、统计回写和权限约束。
- 异步任务失败或部分成功时，直接入库会造成脏试卷。

## 5. 试卷生成格式

生成器内部建议使用稳定 JSON 格式，发布时转换为现有 DTO。

```json
{
  "title": "Java 基础课程阶段测试",
  "description": "基于课程目录和第 1-5 节文档自动生成，发布前请人工审核。",
  "resourceType": "course",
  "resourceId": 1001,
  "expire": 60,
  "passScore": 60,
  "tags": ["Java", "课程测试"],
  "questions": [
    {
      "type": "radio",
      "title": "以下哪个关键字用于定义 Java 类？",
      "options": ["class", "def", "func", "struct"],
      "correctAnswer": "0",
      "score": 5,
      "remark": "class 用于定义 Java 类。",
      "difficulty": "easy",
      "sourceRefs": [
        {
          "resourceType": "course_section",
          "resourceId": 2001,
          "title": "第 1 节：类与对象",
          "url": "/course/lesson/2001",
          "excerpt": "class 关键字用于声明类。"
        }
      ]
    }
  ]
}
```

发布转换规则：

- `title/description/resourceType/resourceId/expire/passScore/tags` 转为 `ExamSaveDto`。
- `totalScore` 不信任 AI 输出，由所有题目分值求和。
- `questions[].type` 必须属于 `radio`、`checkbox`、`trueOrfalse`、`completion`、`answer`。
- `radio/checkbox.options` 转为 JSON 数组字符串后写 `ExamQuestionSaveDto.options`。
- `correctAnswer` 与现有判分逻辑保持一致：单选用选项下标字符串，多选用可解析的下标集合，判断题用布尔或约定值，填空/问答用文本答案。
- `sourceRefs` 不写入 `osh_question` 原字段，使用新增引用表保存。

## 6. 数据模型建议

### 6.1 生成任务表 `osh_exam_generation_task`

记录一次生成请求和执行状态。

核心字段：

- `id`
- `source_type`：`course`、`course_section`、`doc`、`file`、`markdown`、`url`
- `source_id`
- `source_payload`：上传文件地址、外部 URL、粘贴文本摘要等 JSON
- `config_json`：题量、题型比例、难度、分值、语言、是否生成解析等
- `status`：`pending`、`running`、`draft_ready`、`failed`、`published`、`cancelled`
- `draft_id`
- `published_exam_id`
- `error_message`
- `create_by/create_time/update_by/update_time/delete_flag`

### 6.2 试卷草稿表 `osh_exam_generation_draft`

保存可预览、可编辑的 AI 输出。

核心字段：

- `id`
- `task_id`
- `title`
- `description`
- `resource_type`
- `resource_id`
- `exam_json`：完整结构化试卷 JSON
- `quality_report_json`：校验结果、重复题、来源覆盖率、低置信题目
- `status`：`editing`、`ready`、`published`、`discarded`
- `published_exam_id`
- 审计字段

### 6.3 题目资源引用表 `osh_exam_question_ref`

让考试右侧或题目旁边展示对应资料链接。

核心字段：

- `id`
- `exam_id`
- `question_id`
- `ref_type`：`course`、`course_section`、`doc`、`doc_ref`、`file`、`external_url`
- `ref_id`
- `title`
- `url`
- `anchor_type`：`full`、`heading`、`range`、`page`
- `anchor_start`
- `anchor_end`
- `excerpt`
- `sort`
- 审计字段

如果只要求“试卷右侧挂资源链接”，也可以先支持 `question_id` 为空，表示试卷级资料；MVP 推荐同时支持试卷级和题目级。

## 7. 后端模块设计

建议新增包：

```text
com.backstage.system.controller.exam.generation
com.backstage.system.service.exam.generation
com.backstage.system.domain.dto.exam.generation
com.backstage.system.domain.vo.exam.generation
com.backstage.system.mapper.exam.generation
```

核心服务职责：

- `ExamGenerationController`：生成任务创建、状态查询、草稿读取、草稿更新、发布。
- `ExamGenerationService`：编排任务、校验权限、调用内容抽取、AI 生成、草稿保存、发布。
- `ExamSourceResolver`：按来源拉取内容。课程来源读取课程、章节、小节和 `osh_doc_ref`；文档来源读取 `osh_doc`；文件来源走文件解析。
- `DocumentExtractService`：解析 Markdown/PDF/Word/文本，统一输出 `SourceChunk`。
- `ExamAiGenerateClient`：封装模型调用，返回结构化 JSON。
- `ExamDraftValidator`：校验题型、选项、答案、分值、重复题、来源引用。
- `ExamDraftPublishService`：在事务内调用 `IOshExamService.saveExam` 和 `saveExamQuestion`，再写 `osh_exam_question_ref`。

## 8. 后端接口建议

### 创建生成任务

`POST /pc/exam/generation/tasks`

请求：

```json
{
  "sourceType": "course",
  "sourceId": 1001,
  "questionCount": 20,
  "typeRatio": {
    "radio": 10,
    "checkbox": 4,
    "trueOrfalse": 3,
    "completion": 2,
    "answer": 1
  },
  "difficulty": "mixed",
  "expire": 60,
  "passScore": 60,
  "withExplanation": true
}
```

响应：

```json
{
  "taskId": 90001,
  "status": "pending"
}
```

### 查询任务状态

`GET /pc/exam/generation/tasks/{taskId}`

返回任务状态、错误信息、草稿 ID、发布后的试卷 ID。

### 获取草稿

`GET /pc/exam/generation/drafts/{draftId}`

返回试卷 JSON、质量报告、来源列表。

### 更新草稿

`PUT /pc/exam/generation/drafts/{draftId}`

保存人工编辑后的标题、题目、答案、分值和资源引用。

### 发布草稿

`POST /pc/exam/generation/drafts/{draftId}/publish`

在事务内创建正式试卷、写题目、写来源引用，并把任务状态改成 `published`。

## 9. 前端交互设计

建议在现有考试管理入口增加“AI 生成试卷”按钮，打开向导弹窗或独立页面。

步骤：

1. 选择来源：课程、课程小节、课程文档、上传文件、粘贴 Markdown。
2. 配置试卷：题量、题型比例、难度、分值策略、考试时长、及格分、标签。
3. 创建任务：展示异步进度，允许关闭后在任务列表继续查看。
4. 预览草稿：左侧题目编辑，右侧来源资料链接和引用片段。
5. 发布试卷：调用发布接口，成功后跳转现有考试编辑或考试详情。

作答页 `/paper_test/[id].vue` 需要补一个“资料链接侧栏”：

- 默认展示试卷级资源。
- 点击题号时切换为当前题目的来源引用。
- 每个资源项显示标题、类型、片段摘要和“打开资料”链接。
- 没有资源引用时隐藏该区块，不影响现有答题。

## 10. 权限与安全

- 创建生成任务、编辑草稿、发布试卷：复用考试管理权限，建议要求 `exam:create` / `exam:update` 或现有 `canManageExamByRoleLevel()`。
- 读取正式考试：仍走现有 `read` 接口的登录和等级校验。
- 来源内容权限：生成课程或文档试卷时，后端必须验证操作者有管理该课程/文档的权限。
- 上传文件限制：限制文件类型、大小、页数和解析超时；PDF/Word 只抽文本，不执行宏或脚本。
- AI 输出过滤：发布前检查空题、重复题、违法内容、明显泄题提示、答案缺失。
- 审计：记录操作者、来源、提示词版本、模型、发布时间和失败原因。

## 11. 异常处理

- 内容为空：任务失败，提示“未提取到可生成题目的内容”。
- 文档过大：分块处理；超过最大上限时要求选择章节范围。
- AI 输出 JSON 不合法：自动重试一次结构化修复，仍失败则任务失败并保留原始输出摘要。
- 题目不足：允许生成少于目标题量的草稿，但质量报告必须标红。
- 发布失败：事务回滚，不产生半成品试卷。
- 重复发布：通过 `draft.status` 和 `published_exam_id` 幂等返回已发布结果。

## 12. 测试策略

后端单元测试：

- 来源解析：课程、`osh_doc`、Markdown、空文档。
- 试卷 JSON 校验：合法题型、非法题型、非法 options、缺答案、重复题。
- 发布事务：成功创建试卷和题目；题目失败时整体回滚。
- 幂等发布：同一草稿多次发布只返回同一个 `exam_id`。

后端集成测试：

- 创建任务到草稿生成。
- 草稿编辑后发布。
- 发布后现有 `/pc/testpaper/read?id=` 能读取题目。

前端测试：

- AI 生成入口表单校验。
- 任务状态轮询。
- 草稿题目编辑和来源链接展示。
- 作答页资料侧栏在有/无引用时都不破坏布局。

## 13. MVP 边界

第一阶段只做最小可用闭环：

- 来源支持：课程目录 + `osh_doc` Markdown 内容 + 粘贴 Markdown。
- 题型支持：单选、多选、判断、填空、问答。
- 生成方式：异步任务或同步接口均可，但后端数据模型按异步任务设计。
- 草稿支持：预览、编辑、删除题目、发布。
- 发布支持：复用现有考试服务写 `osh_examination` 和 `osh_question`。
- 资源链接：支持试卷级和题目级课程小节/文档链接。

第二阶段：

- PDF/Word 上传解析。
- 更强的题目质量评分、重复题检测、难度分布控制。
- 批量为整个课程生成章节测验。
- 生成历史、模板复用、模型参数配置。

第三阶段：

- 基于用户错题自动补题。
- 根据学习进度动态组卷。
- RAG 引用精确到文档页码、标题或字符范围。

## 14. 实施顺序建议

1. 新增三张表：生成任务、草稿、题目资源引用。
2. 新增后端 DTO/VO/Mapper。
3. 实现 `ExamSourceResolver`，先支持课程和 `osh_doc`。
4. 实现草稿校验和发布服务，先用固定模拟生成器打通流程。
5. 接入真实 AI 生成客户端。
6. 前端新增 AI 生成入口和草稿预览页。
7. 作答页增加资料链接侧栏。
8. 补充单元测试和发布回归测试。

## 15. 关键结论

最佳落地方式是把 AI 生成模块作为现有考试模块的上游“草稿生产线”，而不是替代现有考试模块。这样可以复用已存在的考试列表、作答、记录、权限和题目统计能力，同时通过草稿、校验、引用表解决 AI 输出不稳定和资源链接展示的问题。
