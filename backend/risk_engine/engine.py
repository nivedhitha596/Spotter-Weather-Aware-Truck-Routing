"""
Weather Risk Engine for Spotter Weather-Aware Truck Routing.

Implements deterministic, load-aware risk scoring rules for commercial trucks
based on wind speed (mph), rainfall rate (in/hr), snowfall rate (in/hr), and
cargo load weight (lb).
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from enum import Enum
from typing import Iterable, List


class RiskLevel(str, Enum):
    LOW = "Low"
    MODERATE = "Moderate"
    HIGH = "High"
    SEVERE = "Severe"
    NO_TRAVEL = "No Travel"
    UNAVAILABLE = "Unavailable"


RISK_ORDER: dict[RiskLevel, int] = {
    RiskLevel.LOW: 1,
    RiskLevel.MODERATE: 2,
    RiskLevel.HIGH: 3,
    RiskLevel.SEVERE: 4,
    RiskLevel.NO_TRAVEL: 5,
}


@dataclass(frozen=True)
class RiskAssessment:
    """Result of evaluating weather + load risk at a single checkpoint or hour."""

    risk_level: str
    risk_score: int
    wind_risk: str
    rain_risk: str
    snow_risk: str
    load_adjusted: bool
    reasons: List[str]

    def to_dict(self) -> dict:
        return asdict(self)


def assess_wind_risk(wind_mph: float) -> RiskLevel:
    """Classify base wind risk before load-weight adjustments."""
    wind = max(0.0, float(wind_mph))
    if wind < 25.0:
        return RiskLevel.LOW
    if wind < 35.0:
        return RiskLevel.MODERATE
    if wind < 45.0:
        return RiskLevel.HIGH
    if wind < 55.0:
        return RiskLevel.SEVERE
    return RiskLevel.NO_TRAVEL


def assess_rain_risk(rain_in_hr: float) -> RiskLevel:
    """Classify rainfall rate risk (in/hr)."""
    rain = max(0.0, float(rain_in_hr))
    if rain < 0.10:
        return RiskLevel.LOW
    if rain < 0.25:
        return RiskLevel.MODERATE
    if rain < 0.50:
        return RiskLevel.HIGH
    if rain <= 1.00:
        return RiskLevel.SEVERE
    return RiskLevel.NO_TRAVEL


def assess_snow_risk(snow_in_hr: float) -> RiskLevel:
    """Classify snowfall rate risk (in/hr)."""
    snow = max(0.0, float(snow_in_hr))
    if snow < 0.5:
        return RiskLevel.LOW
    if snow < 1.0:
        return RiskLevel.MODERATE
    if snow < 2.0:
        return RiskLevel.HIGH
    if snow <= 3.0:
        return RiskLevel.SEVERE
    return RiskLevel.NO_TRAVEL


def _max_risk(levels: Iterable[RiskLevel]) -> RiskLevel:
    return max(levels, key=lambda lvl: RISK_ORDER[lvl])


def assess_checkpoint_risk(
    wind_mph: float,
    rain_in_hr: float,
    snow_in_hr: float,
    load_weight_lbs: float = 0.0,
) -> RiskAssessment:
    """
    Evaluate overall truck risk at a weather checkpoint or forecast hour.

    Load rules:
      - Wind >= 55 mph: No Travel for any load
      - Wind 45-54 mph AND load > 30,000 lb: No Travel
      - Wind 35-44 mph AND load > 40,000 lb: Severe
    """
    wind = max(0.0, float(wind_mph))
    rain = max(0.0, float(rain_in_hr))
    snow = max(0.0, float(snow_in_hr))
    load = max(0.0, float(load_weight_lbs))

    base_wind = assess_wind_risk(wind)
    rain_lvl = assess_rain_risk(rain)
    snow_lvl = assess_snow_risk(snow)

    effective_wind = base_wind
    load_adjusted = False
    reasons: List[str] = []

    if wind >= 55.0:
        effective_wind = RiskLevel.NO_TRAVEL
        reasons.append(f"Extreme wind {wind:.1f} mph (>= 55 mph): No Travel for any load")
    elif 45.0 <= wind < 55.0 and load > 30000.0:
        effective_wind = RiskLevel.NO_TRAVEL
        load_adjusted = True
        reasons.append(
            f"Severe wind {wind:.1f} mph with load {load:,.0f} lb (> 30,000 lb): escalated to No Travel"
        )
    elif 35.0 <= wind < 45.0 and load > 40000.0:
        effective_wind = RiskLevel.SEVERE
        load_adjusted = True
        reasons.append(
            f"High wind {wind:.1f} mph with load {load:,.0f} lb (> 40,000 lb): escalated to Severe"
        )

    if not reasons:
        if effective_wind != RiskLevel.LOW:
            reasons.append(f"Wind {wind:.1f} mph ({effective_wind.value})")
        if rain_lvl != RiskLevel.LOW:
            reasons.append(f"Rainfall {rain:.2f} in/hr ({rain_lvl.value})")
        if snow_lvl != RiskLevel.LOW:
            reasons.append(f"Snowfall {snow:.2f} in/hr ({snow_lvl.value})")
        if not reasons:
            reasons.append("Clear/favorable conditions within Low thresholds")

    overall = _max_risk([effective_wind, rain_lvl, snow_lvl])

    return RiskAssessment(
        risk_level=overall.value,
        risk_score=RISK_ORDER[overall],
        wind_risk=effective_wind.value,
        rain_risk=rain_lvl.value,
        snow_risk=snow_lvl.value,
        load_adjusted=load_adjusted,
        reasons=reasons,
    )


def summarize_route_risk(
    checkpoints: List[dict],
    total_distance_miles: float,
    interval_miles: float,
) -> dict:
    """
    Aggregate segment-weighted risk miles and overall route metrics from checkpoints.

    Each checkpoint represents a corridor segment of length up to `interval_miles`
    (with the final segment capped by the remaining route distance).
    """
    if not checkpoints:
        return {
            "weather_available": False,
            "weather_partial": False,
            "unavailable_miles": round(max(0.0, total_distance_miles), 2),
            "severe_miles": None,
            "severe_only_miles": None,
            "no_travel_miles": None,
            "high_miles": None,
            "moderate_miles": None,
            "low_miles": None,
            "average_risk": None,
            "max_risk_level": RiskLevel.UNAVAILABLE.value,
            "max_risk_score": None,
            "has_no_travel": False,
        }

    # Compute segment weights using midpoint distances along the route so the sum
    # of segment miles equals total_distance_miles accurately.
    distances = [float(cp.get("distance_from_start_miles", 0.0)) for cp in checkpoints]
    total = max(0.0, float(total_distance_miles))

    weights: List[float] = []
    if len(checkpoints) == 1:
        weights = [total if total > 0 else float(interval_miles)]
    else:
        for idx, dist in enumerate(distances):
            prev_mid = 0.0 if idx == 0 else (distances[idx - 1] + dist) / 2.0
            next_mid = (
                total
                if idx == len(distances) - 1
                else (dist + distances[idx + 1]) / 2.0
            )
            seg_len = max(0.0, next_mid - prev_mid)
            weights.append(seg_len)

    buckets = {
        RiskLevel.LOW.value: 0.0,
        RiskLevel.MODERATE.value: 0.0,
        RiskLevel.HIGH.value: 0.0,
        RiskLevel.SEVERE.value: 0.0,
        RiskLevel.NO_TRAVEL.value: 0.0,
    }

    available_weight_sum = 0.0
    unavailable_miles = 0.0
    weighted_score_sum = 0.0
    max_score = 0
    max_level = RiskLevel.UNAVAILABLE.value

    for cp, seg_miles in zip(checkpoints, weights):
        is_available = cp.get("weather_available", True)
        level = cp.get("risk_level")
        raw_score = cp.get("risk_score")

        if not is_available or level == RiskLevel.UNAVAILABLE.value or raw_score is None or level not in buckets:
            unavailable_miles += seg_miles
            continue

        score = int(raw_score)
        buckets[level] += seg_miles
        available_weight_sum += seg_miles
        weighted_score_sum += score * seg_miles
        if score > max_score:
            max_score = score
            max_level = level

    if available_weight_sum <= 0.0:
        return {
            "weather_available": False,
            "weather_partial": False,
            "unavailable_miles": round(unavailable_miles, 2),
            "severe_miles": None,
            "severe_only_miles": None,
            "no_travel_miles": None,
            "high_miles": None,
            "moderate_miles": None,
            "low_miles": None,
            "average_risk": None,
            "max_risk_level": RiskLevel.UNAVAILABLE.value,
            "max_risk_score": None,
            "has_no_travel": False,
        }

    severe_only = buckets[RiskLevel.SEVERE.value]
    no_travel = buckets[RiskLevel.NO_TRAVEL.value]

    return {
        "weather_available": True,
        "weather_partial": unavailable_miles > 0.0,
        "unavailable_miles": round(unavailable_miles, 2),
        # Severe miles includes Severe + No Travel exposure for safety ranking,
        # while also exposing no_travel_miles explicitly.
        "severe_miles": round(severe_only + no_travel, 2),
        "severe_only_miles": round(severe_only, 2),
        "no_travel_miles": round(no_travel, 2),
        "high_miles": round(buckets[RiskLevel.HIGH.value], 2),
        "moderate_miles": round(buckets[RiskLevel.MODERATE.value], 2),
        "low_miles": round(buckets[RiskLevel.LOW.value], 2),
        "average_risk": round(weighted_score_sum / available_weight_sum, 2),
        "max_risk_level": max_level,
        "max_risk_score": max_score,
        "has_no_travel": no_travel > 0.0,
    }
