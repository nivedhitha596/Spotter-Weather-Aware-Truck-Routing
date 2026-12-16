"""
Route Recommendation Engine for Spotter.

Ranks alternative truck routes strictly in order of:
  1. Fewest Severe miles (with No Travel miles prioritized as critical)
  2. Fewest High miles
  3. Lowest average risk
  4. Shortest travel time
"""

from __future__ import annotations

from typing import Any, Dict, List


def format_duration(minutes: float) -> str:
    total_mins = max(0, int(round(minutes)))
    hours, mins = divmod(total_mins, 60)
    if hours == 0:
        return f"{mins}m"
    if mins == 0:
        return f"{hours}h"
    return f"{hours}h {mins}m"


def _build_reason(winner: Dict[str, Any], runner_up: Dict[str, Any] | None) -> str:
    w_sum = winner["risk_summary"]
    w_name = winner["name"]

    if runner_up is None:
        return (
            f"{w_name} is the only available corridor with "
            f"{w_sum['severe_miles']:.1f} severe miles, "
            f"{w_sum['high_miles']:.1f} high-risk miles, and "
            f"an average risk score of {w_sum['average_risk']:.2f}."
        )

    r_sum = runner_up["risk_summary"]
    r_name = runner_up["name"]

    if w_sum.get("no_travel_miles", 0.0) < r_sum.get("no_travel_miles", 0.0):
        return (
            f"{w_name} avoids No Travel conditions "
            f"({w_sum['no_travel_miles']:.1f} mi vs {r_sum['no_travel_miles']:.1f} mi on {r_name}), "
            f"keeping severe exposure at {w_sum['severe_miles']:.1f} mi."
        )

    if w_sum["severe_miles"] < r_sum["severe_miles"]:
        return (
            f"{w_name} has the fewest severe-weather miles "
            f"({w_sum['severe_miles']:.1f} mi vs {r_sum['severe_miles']:.1f} mi on {r_name}) "
            f"with an average risk of {w_sum['average_risk']:.2f}."
        )

    if w_sum["high_miles"] < r_sum["high_miles"]:
        return (
            f"Tied on severe exposure ({w_sum['severe_miles']:.1f} mi), {w_name} has fewer high-risk miles "
            f"({w_sum['high_miles']:.1f} mi vs {r_sum['high_miles']:.1f} mi on {r_name})."
        )

    if w_sum["average_risk"] < r_sum["average_risk"]:
        return (
            f"Tied on severe and high-risk miles, {w_name} achieves the lowest average corridor risk "
            f"({w_sum['average_risk']:.2f} vs {r_sum['average_risk']:.2f} on {r_name})."
        )

    return (
        f"Routes have equal weather risk exposure; {w_name} is recommended for the shortest travel time "
        f"({format_duration(winner['duration_minutes'])} vs {format_duration(runner_up['duration_minutes'])} on {r_name})."
    )


def recommend_routes(routes: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Sort and annotate routes according to the exact Spotter recommendation criteria.
    Mutates nothing in-place; returns ranked routes and recommendation summary.
    """
    if not routes:
        return {
            "ranked_routes": [],
            "recommendation": None,
        }

    def sort_key(route: Dict[str, Any]) -> tuple:
        rs = route["risk_summary"]
        return (
            float(rs.get("no_travel_miles", 0.0)),
            float(rs.get("severe_miles", 0.0)),
            float(rs.get("high_miles", 0.0)),
            float(rs.get("average_risk", 1.0)),
            float(route.get("duration_minutes", 0.0)),
        )

    sorted_routes = sorted(routes, key=sort_key)

    ranked_routes: List[Dict[str, Any]] = []
    for idx, route in enumerate(sorted_routes, start=1):
        copy = dict(route)
        copy["rank"] = idx
        copy["is_recommended"] = idx == 1
        ranked_routes.append(copy)

    winner = ranked_routes[0]
    runner_up = ranked_routes[1] if len(ranked_routes) > 1 else None
    reason = _build_reason(winner, runner_up)

    comparison = [
        {
            "route_id": r["id"],
            "name": r["name"],
            "rank": r["rank"],
            "is_recommended": r["is_recommended"],
            "distance_miles": r["distance_miles"],
            "duration_minutes": r["duration_minutes"],
            "eta_display": format_duration(r["duration_minutes"]),
            "estimated_arrival": r.get("estimated_arrival", ""),
            "severe_miles": r["risk_summary"]["severe_miles"],
            "no_travel_miles": r["risk_summary"].get("no_travel_miles", 0.0),
            "high_miles": r["risk_summary"]["high_miles"],
            "moderate_miles": r["risk_summary"].get("moderate_miles", 0.0),
            "low_miles": r["risk_summary"].get("low_miles", 0.0),
            "average_risk": r["risk_summary"]["average_risk"],
            "max_risk_level": r["risk_summary"]["max_risk_level"],
        }
        for r in ranked_routes
    ]

    recommendation = {
        "recommended_route_id": winner["id"],
        "recommended_route_name": winner["name"],
        "reason": reason,
        "severe_miles": winner["risk_summary"]["severe_miles"],
        "no_travel_miles": winner["risk_summary"].get("no_travel_miles", 0.0),
        "high_miles": winner["risk_summary"]["high_miles"],
        "average_risk": winner["risk_summary"]["average_risk"],
        "max_risk_level": winner["risk_summary"]["max_risk_level"],
        "eta_minutes": winner["duration_minutes"],
        "eta_display": format_duration(winner["duration_minutes"]),
        "estimated_arrival": winner.get("estimated_arrival", ""),
        "distance_miles": winner["distance_miles"],
        "risk_comparison": comparison,
    }

    return {
        "ranked_routes": ranked_routes,
        "recommendation": recommendation,
    }
