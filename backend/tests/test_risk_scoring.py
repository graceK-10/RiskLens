import pytest

from app.services.risk_scoring import calculate_risk_scores, score_to_rating


def test_score_to_rating_bands() -> None:
    assert score_to_rating(1) == "low"
    assert score_to_rating(4) == "low"
    assert score_to_rating(5) == "medium"
    assert score_to_rating(9) == "medium"
    assert score_to_rating(10) == "high"
    assert score_to_rating(16) == "high"
    assert score_to_rating(17) == "critical"
    assert score_to_rating(25) == "critical"


def test_calculate_risk_scores_inherent_and_residual() -> None:
    no_controls = calculate_risk_scores(likelihood=4, impact=5, control_effectiveness=1)
    assert no_controls.inherent_score == 20
    assert no_controls.inherent_rating == "critical"
    assert no_controls.residual_score == 20
    assert no_controls.residual_rating == "critical"

    moderate_controls = calculate_risk_scores(likelihood=4, impact=5, control_effectiveness=3)
    assert moderate_controls.inherent_score == 20
    assert moderate_controls.residual_score == 14
    assert moderate_controls.residual_rating == "high"

    strong_controls = calculate_risk_scores(likelihood=4, impact=5, control_effectiveness=5)
    assert strong_controls.inherent_score == 20
    assert strong_controls.residual_score == 8
    assert strong_controls.residual_rating == "medium"


def test_calculate_risk_scores_rejects_out_of_range_inputs() -> None:
    with pytest.raises(ValueError):
        calculate_risk_scores(likelihood=0, impact=3, control_effectiveness=1)
    with pytest.raises(ValueError):
        calculate_risk_scores(likelihood=3, impact=6, control_effectiveness=1)
    with pytest.raises(ValueError):
        calculate_risk_scores(likelihood=3, impact=3, control_effectiveness=0)
    with pytest.raises(ValueError):
        score_to_rating(26)
