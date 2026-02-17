# api/courseware – AI Teacher Assistant Agent（模块化）
"""
基于「课程描述 + 辅助材料」与 RAG，生成全链路教学资源的 AI 教师助教。
所有生成内容均带 Reference：本地 VDB [Source: Filename/Page]，Web [Source: URL]。
"""
from api.courseware.vision_builder import build_course_vision
from api.courseware.activity_designer import design_activities_and_assignments
from api.courseware.teaching_copilot import teaching_copilot
from api.courseware.qa_optimizer import optimize_from_quiz_data
from api.courseware.content_generator import generate_lesson_plan_and_ppt_data

__all__ = [
    "build_course_vision",
    "design_activities_and_assignments",
    "teaching_copilot",
    "optimize_from_quiz_data",
    "generate_lesson_plan_and_ppt_data",
]
