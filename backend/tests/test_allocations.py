import pytest

from app.domain.allocations import AllocationRule, calculate_allocation_preview


def test_fixed_rules_are_reserved_before_percentages() -> None:
    result = calculate_allocation_preview(
        100_000,
        [
            AllocationRule("rent", "fixed", 20_000),
            AllocationRule("savings", "percentage", 5_000),
            AllocationRule("flex", "percentage", 2_500),
        ],
    )

    assert result["fixed_total_poisha"] == 20_000
    assert result["percentage_pool_poisha"] == 80_000
    assert result["allocations"] == [
        {"key": "rent", "amount_poisha": 20_000},
        {"key": "savings", "amount_poisha": 40_000},
        {"key": "flex", "amount_poisha": 20_000},
    ]
    assert result["unallocated_poisha"] == 20_000


def test_percentage_remainder_stays_unallocated() -> None:
    result = calculate_allocation_preview(
        10_001,
        [AllocationRule("save", "percentage", 3_333)],
    )

    assert result["allocations"] == [{"key": "save", "amount_poisha": 3_333}]
    assert result["unallocated_poisha"] == 6_668


def test_percentage_rounding_is_down_to_whole_poisha() -> None:
    result = calculate_allocation_preview(
        5,
        [AllocationRule("bucket", "percentage", 5_000)],
    )

    assert result["allocations"] == [{"key": "bucket", "amount_poisha": 2}]
    assert result["unallocated_poisha"] == 3


@pytest.mark.parametrize(
    ("income", "rules", "message"),
    [
        (-1, [], "Income cannot be negative"),
        (100, [AllocationRule("rent", "fixed", 101)], "cannot exceed available income"),
        (100, [AllocationRule("a", "percentage", 6_000), AllocationRule("b", "percentage", 5_000)], "cannot total more than 100%"),
        (100, [AllocationRule("same", "fixed", 10), AllocationRule("same", "fixed", 10)], "must be unique"),
        (100, [AllocationRule("rent", "fixed", 0)], "greater than zero"),
    ],
)
def test_invalid_inputs_are_rejected(
    income: int,
    rules: list[AllocationRule],
    message: str,
) -> None:
    with pytest.raises(ValueError, match=message):
        calculate_allocation_preview(income, rules)
