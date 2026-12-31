from typing import Literal

from pydantic import BaseModel, Field


class AllocationRuleRequest(BaseModel):
    key: str = Field(min_length=1, max_length=48)
    kind: Literal["fixed", "percentage"]
    # Fixed rules use poisha; percentage rules use basis points (10_000 = 100%).
    value: int = Field(gt=0)


class AllocationPreviewRequest(BaseModel):
    income_poisha: int = Field(ge=0)
    rules: list[AllocationRuleRequest] = Field(default_factory=list, max_length=50)


class AllocationLineResponse(BaseModel):
    key: str
    amount_poisha: int


class AllocationPreviewResponse(BaseModel):
    income_poisha: int
    fixed_total_poisha: int
    percentage_pool_poisha: int
    unallocated_poisha: int
    allocations: list[AllocationLineResponse]
