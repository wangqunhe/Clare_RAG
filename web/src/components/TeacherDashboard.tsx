// web/src/components/TeacherDashboard.tsx
// AI 智能建课：课程描述、文档建议、作业题库、评估分析 + Courseware（愿景、活动、助教、QA 优化、教案 PPT）
import React, { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Label } from "./ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { Loader2, Lightbulb, FileText, ClipboardList, BarChart3, Target, CalendarDays, MessageSquare, TrendingUp, BookOpen, Languages } from "lucide-react";
import {
  apiTeacherStatus,
  apiTeacherCourseDescription,
  apiTeacherDocSuggestion,
  apiTeacherAssignmentQuestions,
  apiTeacherAssessmentAnalysis,
  apiCoursewareVision,
  apiCoursewareActivities,
  apiCoursewareCopilot,
  apiCoursewareQAOptimize,
  apiCoursewareContent,
  type TeacherStatus,
} from "../lib/api";
import { toast } from "sonner";

type FeatureId =
  | "course-description"
  | "doc-suggestion"
  | "assignment-questions"
  | "assessment-analysis"
  | "vision"
  | "activities"
  | "copilot"
  | "qa-optimize"
  | "content";

const FEATURES: { id: FeatureId; title: string; desc: string; icon: React.ReactNode }[] = [
  {
    id: "course-description",
    title: "课程描述生成",
    desc: "根据课程主题生成可用于课程介绍或选课页的简洁描述",
    icon: <FileText className="h-6 w-6" />,
  },
  {
    id: "doc-suggestion",
    title: "课程文档内容建议",
    desc: "针对某一主题或现有文档片段，给出讲义/课件的内容与结构建议",
    icon: <Lightbulb className="h-6 w-6" />,
  },
  {
    id: "assignment-questions",
    title: "作业和题库生成建议",
    desc: "根据主题与周次，给出作业题、练习题或考试题建议与示例",
    icon: <ClipboardList className="h-6 w-6" />,
  },
  {
    id: "assessment-analysis",
    title: "学生学习评估分析",
    desc: "根据学生表现摘要，给出分析结论与教学改进建议",
    icon: <BarChart3 className="h-6 w-6" />,
  },
  {
    id: "vision",
    title: "课程愿景与结构",
    desc: "输出课程定位、学习目标、层级化知识树（含 References）",
    icon: <Target className="h-6 w-6" />,
  },
  {
    id: "activities",
    title: "活动与作业设计",
    desc: "课堂活动、作业、Rubric 设计（含 References）",
    icon: <CalendarDays className="h-6 w-6" />,
  },
  {
    id: "copilot",
    title: "课堂实时助教",
    desc: "根据当前授课内容与学生画像给出即时建议（含 References）",
    icon: <MessageSquare className="h-6 w-6" />,
  },
  {
    id: "qa-optimize",
    title: "Quiz 数据教学优化",
    desc: "基于 Smart Quiz 答题数据分析弱点并给出教学优化建议",
    icon: <TrendingUp className="h-6 w-6" />,
  },
  {
    id: "content",
    title: "教案与 PPT 生成",
    desc: "生成详细教案（Markdown）与可用于 PPT 的结构化数据",
    icon: <BookOpen className="h-6 w-6" />,
  },
];

const BASE_FEATURES = FEATURES.slice(0, 4);
const COURSEWARE_FEATURES = FEATURES.slice(4, 9);

type Props = {
  onBack: () => void;
};

export function TeacherDashboard({ onBack }: Props) {
  const [status, setStatus] = useState<TeacherStatus | null>(null);
  const [loading, setLoading] = useState<FeatureId | null>(null);
  const [results, setResults] = useState<Record<FeatureId, string>>({
    "course-description": "",
    "doc-suggestion": "",
    "assignment-questions": "",
    "assessment-analysis": "",
    vision: "",
    activities: "",
    copilot: "",
    "qa-optimize": "",
    content: "",
  });

  const [topicDescription, setTopicDescription] = useState("");
  const [outlineHint, setOutlineHint] = useState("");
  const [topicDoc, setTopicDoc] = useState("");
  const [docExcerpt, setDocExcerpt] = useState("");
  const [docType, setDocType] = useState("讲义/课件");
  const [topicAssignment, setTopicAssignment] = useState("");
  const [weekOrModule, setWeekOrModule] = useState("");
  const [questionType, setQuestionType] = useState("混合");
  const [assessmentSummary, setAssessmentSummary] = useState("");
  const [courseTopicHint, setCourseTopicHint] = useState("");
  const [visionCourseInfo, setVisionCourseInfo] = useState("");
  const [visionSyllabus, setVisionSyllabus] = useState("");
  const [activitiesTopic, setActivitiesTopic] = useState("");
  const [activitiesObjectives, setActivitiesObjectives] = useState("");
  const [copilotContent, setCopilotContent] = useState("");
  const [copilotProfiles, setCopilotProfiles] = useState("");
  const [qaQuizSummary, setQaQuizSummary] = useState("");
  const [qaCourseTopic, setQaCourseTopic] = useState("");
  const [contentTopic, setContentTopic] = useState("");
  const [contentDuration, setContentDuration] = useState("");
  const [contentOutline, setContentOutline] = useState("");
  const [replyLanguage, setReplyLanguage] = useState<"zh" | "en" | "auto">("en");
  type HistoryItem = { prompt: string; result: string };
  type HistoryState = Record<FeatureId, HistoryItem[]>;
  const [history, setHistory] = useState<HistoryState>(() => ({
    "course-description": [],
    "doc-suggestion": [],
    "assignment-questions": [],
    "assessment-analysis": [],
    vision: [],
    activities: [],
    copilot: [],
    "qa-optimize": [],
    content: [],
  }));

  const addHistory = (id: FeatureId, prompt: string, result: string) => {
    setHistory((h) => ({
      ...h,
      [id]: [{ prompt, result }, ...(h[id] || [])].slice(0, 5),
    }));
  };

  const replyLangParam = replyLanguage === "auto" ? undefined : replyLanguage;

  useEffect(() => {
    apiTeacherStatus()
      .then(setStatus)
      .catch(() => setStatus({ weaviate_configured: false, features: [] }));
  }, []);

  const handleCourseDescription = async () => {
    if (!topicDescription.trim()) {
      toast.error("请输入课程主题");
      return;
    }
    setLoading("course-description");
    setResults((r) => ({ ...r, "course-description": "" }));
    try {
      const res = await apiTeacherCourseDescription({
        topic: topicDescription.trim(),
        outline_hint: outlineHint.trim() || undefined,
        reply_language: replyLangParam,
      });
      setResults((r) => ({ ...r, "course-description": res.description }));
      addHistory("course-description", topicDescription.trim(), res.description);
      if (res.weaviate_used) toast.success("已结合课程知识库生成");
    } catch (e: any) {
      toast.error(e?.message || "生成失败");
    } finally {
      setLoading(null);
    }
  };

  const handleDocSuggestion = async () => {
    if (!topicDoc.trim()) {
      toast.error("请输入主题或章节");
      return;
    }
    setLoading("doc-suggestion");
    setResults((r) => ({ ...r, "doc-suggestion": "" }));
    try {
      const res = await apiTeacherDocSuggestion({
        topic: topicDoc.trim(),
        current_doc_excerpt: docExcerpt.trim() || undefined,
        doc_type: docType.trim() || "讲义/课件",
        reply_language: replyLangParam,
      });
      setResults((r) => ({ ...r, "doc-suggestion": res.suggestion }));
      addHistory("doc-suggestion", topicDoc.trim(), res.suggestion);
      if (res.weaviate_used) toast.success("已结合课程知识库");
    } catch (e: any) {
      toast.error(e?.message || "生成失败");
    } finally {
      setLoading(null);
    }
  };

  const handleAssignmentQuestions = async () => {
    if (!topicAssignment.trim()) {
      toast.error("请输入主题");
      return;
    }
    setLoading("assignment-questions");
    setResults((r) => ({ ...r, "assignment-questions": "" }));
    try {
      const res = await apiTeacherAssignmentQuestions({
        topic: topicAssignment.trim(),
        week_or_module: weekOrModule.trim() || undefined,
        question_type: questionType.trim() || "混合",
        reply_language: replyLangParam,
      });
      setResults((r) => ({ ...r, "assignment-questions": res.suggestion }));
      addHistory("assignment-questions", topicAssignment.trim(), res.suggestion);
      if (res.weaviate_used) toast.success("已结合课程知识库");
    } catch (e: any) {
      toast.error(e?.message || "生成失败");
    } finally {
      setLoading(null);
    }
  };

  const handleAssessmentAnalysis = async () => {
    if (!assessmentSummary.trim()) {
      toast.error("请输入学生评估摘要");
      return;
    }
    setLoading("assessment-analysis");
    setResults((r) => ({ ...r, "assessment-analysis": "" }));
    try {
      const res = await apiTeacherAssessmentAnalysis({
        assessment_summary: assessmentSummary.trim(),
        course_topic_hint: courseTopicHint.trim() || undefined,
        reply_language: replyLangParam,
      });
      setResults((r) => ({ ...r, "assessment-analysis": res.analysis }));
      addHistory("assessment-analysis", assessmentSummary.trim().slice(0, 80) + (assessmentSummary.length > 80 ? "…" : ""), res.analysis);
      if (res.weaviate_used) toast.success("已结合课程知识库");
    } catch (e: any) {
      toast.error(e?.message || "分析失败");
    } finally {
      setLoading(null);
    }
  };

  const handleVision = async () => {
    if (!visionCourseInfo.trim() || !visionSyllabus.trim()) {
      toast.error("请填写课程基本信息与教学大纲");
      return;
    }
    setLoading("vision");
    setResults((r) => ({ ...r, vision: "" }));
    try {
      const res = await apiCoursewareVision({
        course_info: visionCourseInfo.trim(),
        syllabus: visionSyllabus.trim(),
      });
      setResults((r) => ({ ...r, vision: res.content }));
      addHistory("vision", visionCourseInfo.trim().slice(0, 60) + (visionCourseInfo.length > 60 ? "…" : ""), res.content);
      if (res.weaviate_used) toast.success("已结合课程知识库");
    } catch (e: any) {
      toast.error(e?.message || "生成失败");
    } finally {
      setLoading(null);
    }
  };

  const handleActivities = async () => {
    if (!activitiesTopic.trim()) {
      toast.error("请输入主题或模块");
      return;
    }
    setLoading("activities");
    setResults((r) => ({ ...r, activities: "" }));
    try {
      const res = await apiCoursewareActivities({
        topic: activitiesTopic.trim(),
        learning_objectives: activitiesObjectives.trim() || undefined,
      });
      setResults((r) => ({ ...r, activities: res.content }));
      addHistory("activities", activitiesTopic.trim(), res.content);
      if (res.weaviate_used) toast.success("已结合课程知识库");
    } catch (e: any) {
      toast.error(e?.message || "生成失败");
    } finally {
      setLoading(null);
    }
  };

  const handleCopilot = async () => {
    if (!copilotContent.trim()) {
      toast.error("请输入当前授课内容或问题");
      return;
    }
    setLoading("copilot");
    setResults((r) => ({ ...r, copilot: "" }));
    try {
      const profiles = copilotProfiles.trim()
        ? copilotProfiles
            .split("\n")
            .filter((l) => l.trim())
            .map((l) => {
              const parts = l.split(/[:：]/).map((s) => s.trim());
              return { name: parts[0], progress: parts[1], behavior: parts[2] };
            })
        : undefined;
      const res = await apiCoursewareCopilot({
        current_content: copilotContent.trim(),
        student_profiles: profiles,
      });
      setResults((r) => ({ ...r, copilot: res.content }));
      addHistory("copilot", copilotContent.trim().slice(0, 60) + (copilotContent.length > 60 ? "…" : ""), res.content);
      if (res.weaviate_used) toast.success("已结合课程知识库");
    } catch (e: any) {
      toast.error(e?.message || "生成失败");
    } finally {
      setLoading(null);
    }
  };

  const handleQAOptimize = async () => {
    if (!qaQuizSummary.trim()) {
      toast.error("请输入学生答题数据摘要");
      return;
    }
    setLoading("qa-optimize");
    setResults((r) => ({ ...r, "qa-optimize": "" }));
    try {
      const res = await apiCoursewareQAOptimize({
        quiz_summary: qaQuizSummary.trim(),
        course_topic: qaCourseTopic.trim() || undefined,
      });
      setResults((r) => ({ ...r, "qa-optimize": res.content }));
      addHistory("qa-optimize", qaQuizSummary.trim().slice(0, 60) + (qaQuizSummary.length > 60 ? "…" : ""), res.content);
      if (res.weaviate_used) toast.success("已结合课程知识库");
    } catch (e: any) {
      toast.error(e?.message || "生成失败");
    } finally {
      setLoading(null);
    }
  };

  const handleContent = async () => {
    if (!contentTopic.trim()) {
      toast.error("请输入主题或章节");
      return;
    }
    setLoading("content");
    setResults((r) => ({ ...r, content: "" }));
    try {
      const res = await apiCoursewareContent({
        topic: contentTopic.trim(),
        duration: contentDuration.trim() || undefined,
        outline_points: contentOutline.trim() || undefined,
      });
      setResults((r) => ({ ...r, content: res.content }));
      addHistory("content", contentTopic.trim(), res.content);
      if (res.weaviate_used) toast.success("已结合课程知识库");
    } catch (e: any) {
      toast.error(e?.message || "生成失败");
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="h-full flex flex-col bg-background">
      <div className="flex-shrink-0 flex items-center gap-4 px-4 py-3 border-b border-border">
        <div>
          <h1 className="text-lg font-semibold">ClareCourseWare - AI 智能建课</h1>
          <p className="text-sm text-muted-foreground">
            共 9 项功能 · 基于 GENAI 课程知识库
            {status?.weaviate_configured && (
              <span className="ml-2 text-green-600 dark:text-green-400">· 知识库已连接</span>
            )}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Languages className="h-4 w-4 text-muted-foreground" />
          <Select value={replyLanguage} onValueChange={(v: "zh" | "en" | "auto") => setReplyLanguage(v)}>
            <SelectTrigger className="w-[140px]">
              <SelectValue placeholder="回复语言" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="zh">中文</SelectItem>
              <SelectItem value="en">English</SelectItem>
              <SelectItem value="auto">跟随输入</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="ghost" size="sm" onClick={onBack} className="ml-2">
            登出
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-4 md:p-6">
        <div className="max-w-5xl mx-auto space-y-8">
          <section>
            <h2 className="text-sm font-medium text-muted-foreground mb-3 px-1">基础建课（4 项）</h2>
            <div className="grid gap-6 md:grid-cols-2">
          {BASE_FEATURES.map((f) => (
            <Card key={f.id} className="flex flex-col">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">{f.icon}</span>
                  <CardTitle className="text-base">{f.title}</CardTitle>
                </div>
                <CardDescription>{f.desc}</CardDescription>
              </CardHeader>
              <CardContent className="flex-1 flex flex-col gap-3">
                {f.id === "course-description" && (
                  <>
                    <div>
                      <Label>课程主题 / 名称 *</Label>
                      <Input
                        placeholder="例如：检索增强生成 (RAG)"
                        value={topicDescription}
                        onChange={(e) => setTopicDescription(e.target.value)}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label>大纲或要点（可选）</Label>
                      <Textarea
                        placeholder="可粘贴现有大纲要点"
                        value={outlineHint}
                        onChange={(e) => setOutlineHint(e.target.value)}
                        rows={2}
                        className="mt-1"
                      />
                    </div>
                    <Button
                      onClick={handleCourseDescription}
                      disabled={loading === "course-description"}
                    >
                      {loading === "course-description" ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-2" />
                      ) : null}
                      开始使用
                    </Button>
                  </>
                )}
                {f.id === "doc-suggestion" && (
                  <>
                    <div>
                      <Label>主题或章节 *</Label>
                      <Input
                        placeholder="例如：Prompt Engineering 核心原则"
                        value={topicDoc}
                        onChange={(e) => setTopicDoc(e.target.value)}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label>当前已有内容片段（可选）</Label>
                      <Textarea
                        placeholder="可粘贴现有讲义片段"
                        value={docExcerpt}
                        onChange={(e) => setDocExcerpt(e.target.value)}
                        rows={2}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label>文档类型</Label>
                      <Input
                        value={docType}
                        onChange={(e) => setDocType(e.target.value)}
                        className="mt-1"
                      />
                    </div>
                    <Button
                      onClick={handleDocSuggestion}
                      disabled={loading === "doc-suggestion"}
                    >
                      {loading === "doc-suggestion" ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-2" />
                      ) : null}
                      开始使用
                    </Button>
                  </>
                )}
                {f.id === "assignment-questions" && (
                  <>
                    <div>
                      <Label>主题 *</Label>
                      <Input
                        placeholder="例如：RAG 与向量检索"
                        value={topicAssignment}
                        onChange={(e) => setTopicAssignment(e.target.value)}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label>周次 / 模块（可选）</Label>
                      <Input
                        placeholder="例如：Week 7"
                        value={weekOrModule}
                        onChange={(e) => setWeekOrModule(e.target.value)}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label>题型偏好</Label>
                      <Input
                        placeholder="选择题、简答题、开放题、混合"
                        value={questionType}
                        onChange={(e) => setQuestionType(e.target.value)}
                        className="mt-1"
                      />
                    </div>
                    <Button
                      onClick={handleAssignmentQuestions}
                      disabled={loading === "assignment-questions"}
                    >
                      {loading === "assignment-questions" ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-2" />
                      ) : null}
                      开始使用
                    </Button>
                  </>
                )}
                {f.id === "assessment-analysis" && (
                  <>
                    <div>
                      <Label>学生评估摘要 *</Label>
                      <Textarea
                        placeholder="例如：本周作业得分分布、常见错误、参与度简述…"
                        value={assessmentSummary}
                        onChange={(e) => setAssessmentSummary(e.target.value)}
                        rows={4}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label>相关课程主题（可选）</Label>
                      <Input
                        placeholder="便于结合知识库分析"
                        value={courseTopicHint}
                        onChange={(e) => setCourseTopicHint(e.target.value)}
                        className="mt-1"
                      />
                    </div>
                    <Button
                      onClick={handleAssessmentAnalysis}
                      disabled={loading === "assessment-analysis"}
                    >
                      {loading === "assessment-analysis" ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-2" />
                      ) : null}
                      开始使用
                    </Button>
                  </>
                )}

                {history[f.id]?.length > 0 && (
                  <div className="mt-2 space-y-2">
                    <p className="text-xs font-medium text-muted-foreground">历史记录（最近 {Math.min(3, history[f.id].length)} 条）</p>
                    {history[f.id].slice(0, 3).map((item, i) => (
                      <div key={i} className="rounded border border-border bg-muted/40 p-2 text-xs">
                        <p className="truncate text-muted-foreground">{item.prompt}</p>
                        <p className="mt-1 line-clamp-2 whitespace-pre-wrap">{item.result}</p>
                      </div>
                    ))}
                  </div>
                )}
                {results[f.id] && (
                  <div className="mt-2 p-3 rounded-md bg-muted/60 text-sm whitespace-pre-wrap border border-border">
                    {results[f.id]}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
            </div>
          </section>

          <section>
            <h2 className="text-sm font-medium text-muted-foreground mb-3 px-1">Courseware 进阶（5 项）</h2>
            <div className="grid gap-6 md:grid-cols-2">
          {COURSEWARE_FEATURES.map((f) => (
            <Card key={f.id} className="flex flex-col">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">{f.icon}</span>
                  <CardTitle className="text-base">{f.title}</CardTitle>
                </div>
                <CardDescription>{f.desc}</CardDescription>
              </CardHeader>
              <CardContent className="flex-1 flex flex-col gap-3">
                {f.id === "vision" && (
                  <>
                    <div>
                      <Label>课程基本信息 *</Label>
                      <Textarea
                        placeholder="课程名称、面向对象、先修要求等"
                        value={visionCourseInfo}
                        onChange={(e) => setVisionCourseInfo(e.target.value)}
                        rows={2}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label>教学大纲或要点 *</Label>
                      <Textarea
                        placeholder="粘贴大纲或章节要点"
                        value={visionSyllabus}
                        onChange={(e) => setVisionSyllabus(e.target.value)}
                        rows={3}
                        className="mt-1"
                      />
                    </div>
                    <Button onClick={handleVision} disabled={loading === "vision"}>
                      {loading === "vision" ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                      开始使用
                    </Button>
                  </>
                )}
                {f.id === "activities" && (
                  <>
                    <div>
                      <Label>主题/模块 *</Label>
                      <Input
                        placeholder="例如：RAG 检索与排序"
                        value={activitiesTopic}
                        onChange={(e) => setActivitiesTopic(e.target.value)}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label>学习目标（可选）</Label>
                      <Textarea
                        placeholder="本模块希望学生达到的目标"
                        value={activitiesObjectives}
                        onChange={(e) => setActivitiesObjectives(e.target.value)}
                        rows={2}
                        className="mt-1"
                      />
                    </div>
                    <Button onClick={handleActivities} disabled={loading === "activities"}>
                      {loading === "activities" ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                      开始使用
                    </Button>
                  </>
                )}
                {f.id === "copilot" && (
                  <>
                    <div>
                      <Label>当前授课内容/问题 *</Label>
                      <Textarea
                        placeholder="正在讲的内容或学生提出的问题"
                        value={copilotContent}
                        onChange={(e) => setCopilotContent(e.target.value)}
                        rows={3}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label>学生画像（可选，每行一人）</Label>
                      <Textarea
                        placeholder="姓名: 进度: 行为简述"
                        value={copilotProfiles}
                        onChange={(e) => setCopilotProfiles(e.target.value)}
                        rows={2}
                        className="mt-1"
                      />
                    </div>
                    <Button onClick={handleCopilot} disabled={loading === "copilot"}>
                      {loading === "copilot" ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                      开始使用
                    </Button>
                  </>
                )}
                {f.id === "qa-optimize" && (
                  <>
                    <div>
                      <Label>学生答题数据摘要 *</Label>
                      <Textarea
                        placeholder="Smart Quiz 答题统计、错题分布等"
                        value={qaQuizSummary}
                        onChange={(e) => setQaQuizSummary(e.target.value)}
                        rows={4}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label>相关课程主题（可选）</Label>
                      <Input
                        placeholder="便于结合知识库"
                        value={qaCourseTopic}
                        onChange={(e) => setQaCourseTopic(e.target.value)}
                        className="mt-1"
                      />
                    </div>
                    <Button onClick={handleQAOptimize} disabled={loading === "qa-optimize"}>
                      {loading === "qa-optimize" ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                      开始使用
                    </Button>
                  </>
                )}
                {f.id === "content" && (
                  <>
                    <div>
                      <Label>主题/章节 *</Label>
                      <Input
                        placeholder="例如：Prompt Engineering 基础"
                        value={contentTopic}
                        onChange={(e) => setContentTopic(e.target.value)}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label>课时/时长（可选）</Label>
                      <Input
                        placeholder="例如：45 分钟"
                        value={contentDuration}
                        onChange={(e) => setContentDuration(e.target.value)}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label>大纲要点（可选）</Label>
                      <Textarea
                        placeholder="本节要讲的要点"
                        value={contentOutline}
                        onChange={(e) => setContentOutline(e.target.value)}
                        rows={2}
                        className="mt-1"
                      />
                    </div>
                    <Button onClick={handleContent} disabled={loading === "content"}>
                      {loading === "content" ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                      开始使用
                    </Button>
                  </>
                )}
                {history[f.id]?.length > 0 && (
                  <div className="mt-2 space-y-2">
                    <p className="text-xs font-medium text-muted-foreground">历史记录（最近 {Math.min(3, history[f.id].length)} 条）</p>
                    {history[f.id].slice(0, 3).map((item, i) => (
                      <div key={i} className="rounded border border-border bg-muted/40 p-2 text-xs">
                        <p className="truncate text-muted-foreground">{item.prompt}</p>
                        <p className="mt-1 line-clamp-2 whitespace-pre-wrap">{item.result}</p>
                      </div>
                    ))}
                  </div>
                )}
                {results[f.id] && (
                  <div className="mt-2 p-3 rounded-md bg-muted/60 text-sm whitespace-pre-wrap border border-border">
                    {results[f.id]}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
