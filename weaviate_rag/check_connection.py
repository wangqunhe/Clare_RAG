#!/usr/bin/env python3
"""检查 Weaviate 连接是否正常（读取 .env 中的 WEAVIATE_URL / WEAVIATE_API_KEY）。"""
import os
import sys

_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, _ROOT)
try:
    from dotenv import load_dotenv
    load_dotenv(os.path.join(_ROOT, ".env"))
except Exception:
    pass

def main():
    url = (os.getenv("WEAVIATE_URL") or "").strip().rstrip("/")
    key = (os.getenv("WEAVIATE_API_KEY") or "").strip()
    if not url:
        print("未设置 WEAVIATE_URL（可在项目根 .env 中配置）")
        sys.exit(1)
    if not key:
        print("未设置 WEAVIATE_API_KEY")
        sys.exit(1)
    if not url.startswith("http"):
        url = "https://" + url
    if "/v1" in url:
        url = url.split("/v1")[0].rstrip("/")
    print("WEAVIATE_URL =", url)
    print("连接中...")
    try:
        from weaviate_rag.weaviate_ingest import _get_client
        client = _get_client(url, key)
        ok = client.is_ready()
        client.close()
        if ok:
            print("OK: Weaviate 连接正常（官方 client）")
        else:
            print("WARN: 已连接但 is_ready() 为 False，请检查集群状态")
    except Exception as e:
        print("官方 client 失败:", e)
        print("尝试 REST (.well-known/ready)...")
        try:
            import httpx
            from weaviate_rag.weaviate_ingest import _ascii_key
            base = url.rstrip("/") + "/v1"
            r = httpx.get(f"{base}/.well-known/ready", headers={"Authorization": f"Bearer {_ascii_key(key)}"}, timeout=15)
            if r.status_code == 200:
                print("OK: Weaviate 连接正常（REST）。建索引时可设 USE_WEAVIATE_REST_INGEST=1 直接走 REST 入库。")
            else:
                print("FAIL: REST 返回", r.status_code)
                sys.exit(1)
        except Exception as e2:
            print("FAIL:", e2)
            sys.exit(1)

if __name__ == "__main__":
    main()
