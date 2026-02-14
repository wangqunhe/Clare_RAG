// web/src/components/TeacherDashboard.tsx
// AI 智能建课：课程描述、文档建议、作业题库建议、学习评估分析
import React, { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Label } from "./ui/label";
import { ArrowLeft, Loader2, Lightbulb, FileText, ClipboardList, BarChart3 } from "lucide-react";
import {
  apiTeacherStatus,
  apiTeacherCourseDescription,
  apiTeacherDocSuggestion,
  apiTeacherAssignmentQuestions,
  apiTeacherAssessmentAnalysis,
  type TeacherStatus,
} from "../lib/api";
import { toast } from "sonner";

type FeatureId = "course-description" | "doc-suggestion" | "assignment-questions" | "assessment-analysis";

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
];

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

  useEffect(() => {
    apiTeacherStatus()
      .then(setStatus)
      .catch(() => setStatus({ weaviate_configured: false, features: [] }));
  }, []);

  const handleCourseDescription = async () => {
    if (!topic.trim()) {
      toast.error("请输入课程主题");
      return;
    }
    setLoading("course-description");
    setResults((r) => ({ ...r, "course-description": "" }));
    try {
      const res = await apiTeacherCourseDescription({
        topic: topic.trim(),
        outline_hint: outlineHint.trim() || undefined,
      });
      setResults((r) => ({ ...r, "course-description": res.description }));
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
      });
      setResults((r) => ({ ...r, "doc-suggestion": res.suggestion }));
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
      });
      setResults((r) => ({ ...r, "assignment-questions": res.suggestion }));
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
      });
      setResults((r) => ({ ...r, "assessment-analysis": res.analysis }));
      if (res.weaviate_used) toast.success("已结合课程知识库");
    } catch (e: any) {
      toast.error(e?.message || "分析失败");
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="h-full flex flex-col bg-background">
      <div className="flex-shrink-0 flex items-center gap-4 px-4 py-3 border-b border-border">
        <Button variant="ghost" size="icon" onClick={onBack} title="返回">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="text-lg font-semibold">AI 智能建课</h1>
          <p className="text-sm text-muted-foreground">
            基于 GENAI 课程知识库，辅助设计与改进课程
            {status?.weaviate_configured && (
              <span className="ml-2 text-green-600 dark:text-green-400">· 知识库已连接</span>
            )}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-4 md:p-6">
        <div className="grid gap-6 md:grid-cols-2 max-w-5xl mx-auto">
          {FEATURES.map((f) => (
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

                {results[f.id] && (
                  <div className="mt-2 p-3 rounded-md bg-muted/60 text-sm whitespace-pre-wrap border border-border">
                    {results[f.id]}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
