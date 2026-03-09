"""
混合检索：Vector + BM25，alpha 可配置（建议 0.7）。
建索引若用了 MiniLM 回退，检索时也需用同一模型（通过 USE_WEAVIATE_RAG_EMBEDDING_FALLBACK=1 或 WEAVIATE_RAG_EMBEDDING_MODEL=minilm）。
"""
import logging
import os
from typing import Any, List, Optional

logger = logging.getLogger(__name__)


def _embed_model_name() -> str:
    v = (os.getenv("USE_WEAVIATE_RAG_EMBEDDING_FALLBACK") or os.getenv("WEAVIATE_RAG_EMBEDDING_MODEL") or "").strip().lower()
    if v in ("1", "true", "yes", "minilm"):
        return "sentence-transformers/all-MiniLM-L6-v2"
    return "BAAI/bge-m3"


def hybrid_search(
    weaviate_url: str,
    weaviate_api_key: str,
    query: str,
    *,
    collection_name: str = "RAGChunksBGE",
    top_k: int = 8,
    alpha: float = 0.7,
    embed_model_name: Optional[str] = None,
    device: Optional[str] = None,
) -> List[dict]:
    """
    对 query 向量化后在 Weaviate 上做 hybrid（向量 + BM25）检索。
    embed_model_name 默认由环境变量决定，与建索引时一致。
    返回列表：每项 {"text", "source", "page_number", "chunk_index", "score"}。
    """
    if not query or not query.strip():
        return []
    if embed_model_name is None:
        embed_model_name = _embed_model_name()

    from .embedding import embed_texts_batch
    import weaviate
    from weaviate.classes.init import Auth

    # 查询向量（与建索引同模型）
    query_vectors = embed_texts_batch([query.strip()], model_name=embed_model_name, device=device)
    if not query_vectors:
        return []
    query_vector = query_vectors[0]

    client = weaviate.connect_to_weaviate_cloud(
        cluster_url=weaviate_url,
        auth_credentials=Auth.api_key(weaviate_api_key),
    )
    try:
        if not client.is_ready():
            logger.warning("Weaviate 未就绪")
            return []
        coll = client.collections.get(collection_name)
        # 无 vectorizer 时需传 query 向量；部分 client 版本 hybrid 支持 vector= 参数
        try:
            response = coll.query.hybrid(
                query=query.strip(),
                vector=query_vector,
                limit=top_k,
                alpha=alpha,
            )
        except (TypeError, AttributeError):
            # 若不支持 vector=，退化为纯向量检索
            response = coll.query.near_vector(
                near_vector=query_vector,
                limit=top_k,
            )
        out = []
        for obj in response.objects:
            props = obj.properties or {}
            out.append({
                "text": props.get("text", ""),
                "source": props.get("source", ""),
                "page_number": props.get("page_number"),
                "chunk_index": props.get("chunk_index"),
                "score": getattr(obj.metadata, "score", None),
            })
        return out
    except Exception as e:
        logger.exception("hybrid_search 失败: %s", e)
        return []
    finally:
        client.close()
