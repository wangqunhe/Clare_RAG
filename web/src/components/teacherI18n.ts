// web/src/components/teacherI18n.ts
// 国际化文本（教师模块）

export type Language = "zh" | "en";

export const i18n = {
  zh: {
    title: "ClareCourseWare - AI 智能建课",
    subtitle: "共 9 项功能 · 基于 GENAI 课程知识库",
    knowledgeBaseConnected: "· 知识库已连接",
    logout: "登出",
    replyLanguage: "回复语言",
    followInput: "跟随输入",
    basicCourseBuilding: "基础建课（4 项）",
    coursewareAdvanced: "Courseware 进阶（5 项）",
    startUsing: "开始使用",
    history: "历史记录（最近 {count} 条）",
    knowledgeBaseUsed: "已结合课程知识库",
    features: {
      "course-description": {
        title: "课程描述生成",
        desc: "根据课程主题生成可用于课程介绍或选课页的简洁描述",
      },
      "doc-suggestion": {
        title: "课程文档内容建议",
        desc: "针对某一主题或现有文档片段，给出讲义/课件的内容与结构建议",
      },
      "assignment-questions": {
        title: "作业和题库生成建议",
        desc: "根据主题与周次，给出作业题、练习题或考试题建议与示例",
      },
      "assessment-analysis": {
        title: "学生学习评估分析",
        desc: "根据学生表现摘要，给出分析结论与教学改进建议",
      },
      vision: {
        title: "课程愿景与结构",
        desc: "输出课程定位、学习目标、层级化知识树（含 References）",
      },
      activities: {
        title: "活动与作业设计",
        desc: "课堂活动、作业、Rubric 设计（含 References）",
      },
      copilot: {
        title: "课堂实时助教",
        desc: "根据当前授课内容与学生画像给出即时建议（含 References）",
      },
      "qa-optimize": {
        title: "Quiz 数据教学优化",
        desc: "基于 Smart Quiz 答题数据分析弱点并给出教学优化建议",
      },
      content: {
        title: "教案与 PPT 生成",
        desc: "生成详细教案（Markdown）与可用于 PPT 的结构化数据",
      },
    },
  },
  en: {
    title: "ClareCourseWare - AI Course Builder",
    subtitle: "9 Features · Powered by GENAI Course Knowledge Base",
    knowledgeBaseConnected: "· Knowledge Base Connected",
    logout: "Logout",
    replyLanguage: "Reply Language",
    followInput: "Follow Input",
    basicCourseBuilding: "Basic Course Building (4 items)",
    coursewareAdvanced: "Courseware Advanced (5 items)",
    startUsing: "Start Using",
    history: "History (Latest {count} entries)",
    knowledgeBaseUsed: "Knowledge base integrated",
    features: {
      "course-description": {
        title: "Course Description Generation",
        desc: "Generate concise descriptions for course introductions or course selection pages based on course topics",
      },
      "doc-suggestion": {
        title: "Course Document Content Suggestions",
        desc: "Provide content and structure suggestions for lecture notes/slides based on topics or existing document excerpts",
      },
      "assignment-questions": {
        title: "Assignment and Question Bank Suggestions",
        desc: "Provide suggestions and examples for assignments, exercises, or exam questions based on topics and weeks",
      },
      "assessment-analysis": {
        title: "Student Learning Assessment Analysis",
        desc: "Provide analysis conclusions and teaching improvement suggestions based on student performance summaries",
      },
      vision: {
        title: "Course Vision and Structure",
        desc: "Output course positioning, learning objectives, hierarchical knowledge tree (with References)",
      },
      activities: {
        title: "Activity and Assignment Design",
        desc: "Classroom activities, assignments, Rubric design (with References)",
      },
      copilot: {
        title: "Real-time Classroom Assistant",
        desc: "Provide instant suggestions based on current teaching content and student profiles (with References)",
      },
      "qa-optimize": {
        title: "Quiz Data Teaching Optimization",
        desc: "Analyze weaknesses and provide teaching optimization suggestions based on Smart Quiz answer data",
      },
      content: {
        title: "Lesson Plan and PPT Generation",
        desc: "Generate detailed lesson plans (Markdown) and structured data for PPT",
      },
    },
  },
};

export function getText(lang: Language, key: string, params?: Record<string, string | number>): string {
  const keys = key.split(".");
  let value: any = i18n[lang];
  for (const k of keys) {
    value = value?.[k];
  }
  if (typeof value !== "string") return key;
  if (params) {
    return value.replace(/\{(\w+)\}/g, (_, p) => String(params[p] ?? `{${p}}`));
  }
  return value;
}
