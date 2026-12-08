from dataclasses import dataclass

RISK_CATEGORIES = (
    "access_control",
    "data_protection",
    "incident_response",
    "third_party_risk",
    "business_continuity",
    "governance_compliance",
    "other",
)

FINDING_TYPES = (
    "missing_requirement",
    "unclear_documentation",
    "inferred_risk",
)

RISK_STATUSES = (
    "open",
    "in_progress",
    "mitigated",
    "accepted",
    "closed",
)

COMPLIANCE_FRAMEWORKS = (
    "general_grc",
    "iso_27001",
    "nist_csf",
    "soc_2",
)


@dataclass(frozen=True)
class RiskScoreResult:
    """Deterministic inherent and residual risk calculation output."""

    likelihood: int
    impact: int
    inherent_score: int
    inherent_rating: str
    control_effectiveness: int
    residual_score: int
    residual_rating: str


def score_to_rating(score: int) -> str:
    """Map a 1-25 risk score to a standard enterprise severity band."""
    if score < 1 or score > 25:
        raise ValueError(f"Risk score must be between 1 and 25, got {score}.")
    if score <= 4:
        return "low"
    if score <= 9:
        return "medium"
    if score <= 16:
        return "high"
    return "critical"


def calculate_risk_scores(
    *,
    likelihood: int,
    impact: int,
    control_effectiveness: int = 1,
) -> RiskScoreResult:
    """Compute deterministic inherent and residual risk scores and ratings."""
    if not (1 <= likelihood <= 5):
        raise ValueError(f"Likelihood must be between 1 and 5, got {likelihood}.")
    if not (1 <= impact <= 5):
        raise ValueError(f"Impact must be between 1 and 5, got {impact}.")
    if not (1 <= control_effectiveness <= 5):
        raise ValueError(
            f"Control effectiveness must be between 1 and 5, got {control_effectiveness}."
        )

    inherent_score = likelihood * impact
    inherent_rating = score_to_rating(inherent_score)

    # Effectiveness 1 (none) -> 1.00x; 2 -> 0.85x; 3 -> 0.70x; 4 -> 0.55x; 5 (strong) -> 0.40x.
    reduction_factor = 1.0 - (control_effectiveness - 1) * 0.15
    residual_score = max(1, round(inherent_score * reduction_factor))
    residual_rating = score_to_rating(residual_score)

    return RiskScoreResult(
        likelihood=likelihood,
        impact=impact,
        inherent_score=inherent_score,
        inherent_rating=inherent_rating,
        control_effectiveness=control_effectiveness,
        residual_score=residual_score,
        residual_rating=residual_rating,
    )
