# api/routes_teacher.py
"""教师 Agent API：课程描述、文档建议、作业题库建议、学习评估分析。"""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from api.teacher_agent import (
    generate_course_description,
    suggest_course_doc_content,
    suggest_assignments_questions,
    analyze_student_assessment,
)
from api.config import USE_WEAVIATE

router = APIRouter(tags=["teacher"])


class CourseDescriptionRequest(BaseModel):
    topic: str = Field(..., min_length=1, description="课程主题/名称")
    outline_hint: str | None = Field(None, description="可选：大纲或要点")
    reply_language: str | None = Field(None, description="回复语言：zh=中文, en=English")
    history: list | None = Field(None, description="对话历史：[(user_msg, assistant_msg), ...]")
    userMessage: str | None = Field(None, description="持续对话时的用户消息（可选）")


class CourseDescriptionResponse(BaseModel):
    ok: bool = True
    description: str
    weaviate_used: bool = False


@router.post("/api/teacher/course-description", response_model=CourseDescriptionResponse)
def post_course_description(req: CourseDescriptionRequest):
    """课程描述生成。"""
    try:
        desc = generate_course_description(
            topic=req.topic.strip(),
            outline_hint=req.outline_hint.strip() if req.outline_hint else None,
            reply_language=req.reply_language.strip() if req.reply_language else None,
            history=req.history,
            user_message=req.userMessage.strip() if req.userMessage else None,
        )
        return CourseDescriptionResponse(
            description=desc,
            weaviate_used=USE_WEAVIATE,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class DocSuggestionRequest(BaseModel):
    topic: str = Field(..., min_length=1, description="主题或章节")
    current_doc_excerpt: str | None = Field(None, description="当前已有内容片段")
    doc_type: str = Field("讲义/课件", description="文档类型")
    reply_language: str | None = Field(None, description="回复语言：zh=中文, en=English")
    history: list | None = Field(None, description="对话历史：[(user_msg, assistant_msg), ...]")


class DocSuggestionResponse(BaseModel):
    ok: bool = True
    suggestion: str
    weaviate_used: bool = False


@router.post("/api/teacher/doc-suggestion", response_model=DocSuggestionResponse)
def post_doc_suggestion(req: DocSuggestionRequest):
    """课程文档内容建议。"""
    try:
        suggestion = suggest_course_doc_content(
            topic=req.topic.strip(),
            current_doc_excerpt=req.current_doc_excerpt.strip() if req.current_doc_excerpt else None,
            doc_type=req.doc_type.strip() or "讲义/课件",
            reply_language=req.reply_language.strip() if req.reply_language else None,
            history=req.history,
        )
        return DocSuggestionResponse(
            suggestion=suggestion,
            weaviate_used=USE_WEAVIATE,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class AssignmentQuestionsRequest(BaseModel):
    topic: str = Field(..., min_length=1, description="主题")
    week_or_module: str | None = Field(None, description="周次/模块")
    question_type: str = Field("混合", description="题型：选择题、简答题、开放题、混合")
    reply_language: str | None = Field(None, description="回复语言：zh=中文, en=English")
    history: list | None = Field(None, description="对话历史：[(user_msg, assistant_msg), ...]")


class AssignmentQuestionsResponse(BaseModel):
    ok: bool = True
    suggestion: str
    weaviate_used: bool = False


@router.post("/api/teacher/assignment-questions", response_model=AssignmentQuestionsResponse)
def post_assignment_questions(req: AssignmentQuestionsRequest):
    """作业和题库生成建议。"""
    try:
        suggestion = suggest_assignments_questions(
            topic=req.topic.strip(),
            week_or_module=req.week_or_module.strip() if req.week_or_module else None,
            question_type=req.question_type.strip() or "混合",
            reply_language=req.reply_language.strip() if req.reply_language else None,
            history=req.history,
        )
        return AssignmentQuestionsResponse(
            suggestion=suggestion,
            weaviate_used=USE_WEAVIATE,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class AssessmentAnalysisRequest(BaseModel):
    assessment_summary: str = Field(..., min_length=1, description="学生表现/评估摘要")
    course_topic_hint: str | None = Field(None, description="可选：相关课程主题")
    reply_language: str | None = Field(None, description="回复语言：zh=中文, en=English")
    history: list | None = Field(None, description="对话历史：[(user_msg, assistant_msg), ...]")


class AssessmentAnalysisResponse(BaseModel):
    ok: bool = True
    analysis: str
    weaviate_used: bool = False


@router.post("/api/teacher/assessment-analysis", response_model=AssessmentAnalysisResponse)
def post_assessment_analysis(req: AssessmentAnalysisRequest):
    """学生学习评估分析。"""
    try:
        analysis = analyze_student_assessment(
            assessment_summary=req.assessment_summary.strip(),
            course_topic_hint=req.course_topic_hint.strip() if req.course_topic_hint else None,
            reply_language=req.reply_language.strip() if req.reply_language else None,
            history=req.history,
        )
        return AssessmentAnalysisResponse(
            analysis=analysis,
            weaviate_used=USE_WEAVIATE,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/api/teacher/status")
def get_teacher_status():
    """教师 Agent 状态（是否已配置 Weaviate）；含 Courseware 模块入口。"""
    return {
        "weaviate_configured": USE_WEAVIATE,
        "features": [
            "course-description",
            "doc-suggestion",
            "assignment-questions",
            "assessment-analysis",
        ],
        "courseware_modules": [
            "vision", "activities", "copilot", "qa-optimize", "content",
        ],
        "courseware_base": "/api/courseware",
    }
