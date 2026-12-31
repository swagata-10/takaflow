from dataclasses import dataclass
from typing import Literal

AllocationKind = Literal["fixed", "percentage"]
BASIS_POINTS_PER_WHOLE = 10_000


@dataclass(frozen=True)
class AllocationRule:
    key: str
    kind: AllocationKind
    value: int


def calculate_allocation_preview(
    income_poisha: int,
    rules: list[AllocationRule],
) -> dict[str, object]:
    """Calculate a deterministic preview using integer poisha only.

    Provisional policy: fixed rules are reserved first; percentage rules apply
    to the remainder. Percentage values use basis points, where 10_000 is 100%.
    Each percentage line rounds down to a whole poisha and leaves any residual
    unallocated.
    """
    if income_poisha < 0:
        raise ValueError("Income cannot be negative.")

    keys = [rule.key for rule in rules]
    if len(keys) != len(set(keys)):
        raise ValueError("Allocation keys must be unique.")

    for rule in rules:
        if not rule.key.strip():
            raise ValueError("Allocation keys cannot be blank.")
        if rule.value <= 0:
            raise ValueError("Allocation values must be greater than zero.")
        if rule.kind not in ("fixed", "percentage"):
            raise ValueError("Allocation kind must be fixed or percentage.")
        if rule.kind == "percentage" and rule.value > BASIS_POINTS_PER_WHOLE:
            raise ValueError("A percentage rule cannot exceed 100%.")

    fixed_total = sum(
        rule.value for rule in rules if rule.kind == "fixed"
    )
    percentage_total = sum(
        rule.value for rule in rules if rule.kind == "percentage"
    )

    if fixed_total > income_poisha:
        raise ValueError("Fixed allocations cannot exceed available income.")
    if percentage_total > BASIS_POINTS_PER_WHOLE:
        raise ValueError("Percentage allocations cannot total more than 100%.")

    percentage_pool = income_poisha - fixed_total
    allocations: list[dict[str, int | str]] = []
    allocated_percentage_poisha = 0

    for rule in rules:
        if rule.kind == "fixed":
            amount_poisha = rule.value
        else:
            amount_poisha = percentage_pool * rule.value // BASIS_POINTS_PER_WHOLE
            allocated_percentage_poisha += amount_poisha

        allocations.append({
            "key": rule.key,
            "amount_poisha": amount_poisha,
        })

    unallocated_poisha = percentage_pool - allocated_percentage_poisha
    return {
        "income_poisha": income_poisha,
        "fixed_total_poisha": fixed_total,
        "percentage_pool_poisha": percentage_pool,
        "unallocated_poisha": unallocated_poisha,
        "allocations": allocations,
    }
