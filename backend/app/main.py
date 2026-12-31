from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.allocations import router as allocations_router

app = FastAPI(
    title="TakaFlow API",
    description="Personal finance workspace API",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


@app.get("/health", tags=["system"])
def health() -> dict[str, str]:
    return {"status": "ok", "service": "takaflow-api"}


app.include_router(allocations_router, prefix="/api/v1")
