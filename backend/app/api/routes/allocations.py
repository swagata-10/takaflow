from fastapi import APIRouter, HTTPException

from app.domain.allocations import AllocationRule, calculate_allocation_preview
from app.schemas.allocations import (
    AllocationPreviewRequest,
    AllocationPreviewResponse,
)

router = APIRouter(tags=["allocations"])


@router.post(
    "/allocations/preview",
    response_model=AllocationPreviewResponse,
    summary="Preview an income allocation plan",
)
def preview_allocations(
    request: AllocationPreviewRequest,
) -> AllocationPreviewResponse:
    rules = [
        AllocationRule(key=rule.key, kind=rule.kind, value=rule.value)
        for rule in request.rules
    ]

    try:
        result = calculate_allocation_preview(request.income_poisha, rules)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    return AllocationPreviewResponse(**result)
