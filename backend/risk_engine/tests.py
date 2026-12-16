"""Comprehensive unit tests for the Spotter Weather Risk Engine."""

from django.test import SimpleTestCase

from .engine import RiskLevel, assess_checkpoint_risk, summarize_route_risk


class WeatherRiskEngineTests(SimpleTestCase):
    def test_wind_exact_thresholds(self):
        self.assertEqual(assess_checkpoint_risk(0.0, 0, 0, 10000).risk_level, RiskLevel.LOW.value)
        self.assertEqual(assess_checkpoint_risk(24.99, 0, 0, 10000).risk_level, RiskLevel.LOW.value)
        self.assertEqual(assess_checkpoint_risk(25.0, 0, 0, 10000).risk_level, RiskLevel.MODERATE.value)
        self.assertEqual(assess_checkpoint_risk(34.99, 0, 0, 10000).risk_level, RiskLevel.MODERATE.value)
        self.assertEqual(assess_checkpoint_risk(35.0, 0, 0, 10000).risk_level, RiskLevel.HIGH.value)
        self.assertEqual(assess_checkpoint_risk(44.99, 0, 0, 10000).risk_level, RiskLevel.HIGH.value)
        self.assertEqual(assess_checkpoint_risk(45.0, 0, 0, 10000).risk_level, RiskLevel.SEVERE.value)
        self.assertEqual(assess_checkpoint_risk(54.99, 0, 0, 10000).risk_level, RiskLevel.SEVERE.value)
        self.assertEqual(assess_checkpoint_risk(55.0, 0, 0, 0).risk_level, RiskLevel.NO_TRAVEL.value)

    def test_rain_exact_thresholds(self):
        self.assertEqual(assess_checkpoint_risk(0, 0.099, 0).risk_level, RiskLevel.LOW.value)
        self.assertEqual(assess_checkpoint_risk(0, 0.10, 0).risk_level, RiskLevel.MODERATE.value)
        self.assertEqual(assess_checkpoint_risk(0, 0.249, 0).risk_level, RiskLevel.MODERATE.value)
        self.assertEqual(assess_checkpoint_risk(0, 0.25, 0).risk_level, RiskLevel.HIGH.value)
        self.assertEqual(assess_checkpoint_risk(0, 0.499, 0).risk_level, RiskLevel.HIGH.value)
        self.assertEqual(assess_checkpoint_risk(0, 0.50, 0).risk_level, RiskLevel.SEVERE.value)
        self.assertEqual(assess_checkpoint_risk(0, 1.00, 0).risk_level, RiskLevel.SEVERE.value)
        self.assertEqual(assess_checkpoint_risk(0, 1.001, 0).risk_level, RiskLevel.NO_TRAVEL.value)

    def test_snow_exact_thresholds(self):
        self.assertEqual(assess_checkpoint_risk(0, 0, 0.499).risk_level, RiskLevel.LOW.value)
        self.assertEqual(assess_checkpoint_risk(0, 0, 0.50).risk_level, RiskLevel.MODERATE.value)
        self.assertEqual(assess_checkpoint_risk(0, 0, 0.999).risk_level, RiskLevel.MODERATE.value)
        self.assertEqual(assess_checkpoint_risk(0, 0, 1.00).risk_level, RiskLevel.HIGH.value)
        self.assertEqual(assess_checkpoint_risk(0, 0, 1.999).risk_level, RiskLevel.HIGH.value)
        self.assertEqual(assess_checkpoint_risk(0, 0, 2.00).risk_level, RiskLevel.SEVERE.value)
        self.assertEqual(assess_checkpoint_risk(0, 0, 3.00).risk_level, RiskLevel.SEVERE.value)
        self.assertEqual(assess_checkpoint_risk(0, 0, 3.001).risk_level, RiskLevel.NO_TRAVEL.value)

    def test_load_weight_boundary_rules(self):
        # Wind 35-44 mph and load > 40,000 lb -> Severe (40,000 lb stays High)
        at_40k = assess_checkpoint_risk(35.0, 0, 0, 40000)
        self.assertEqual(at_40k.risk_level, RiskLevel.HIGH.value)
        self.assertFalse(at_40k.load_adjusted)

        over_40k = assess_checkpoint_risk(35.0, 0, 0, 40001)
        self.assertEqual(over_40k.risk_level, RiskLevel.SEVERE.value)
        self.assertTrue(over_40k.load_adjusted)

        # Wind 45-54 mph and load > 30,000 lb -> No Travel (30,000 lb stays Severe)
        at_30k = assess_checkpoint_risk(45.0, 0, 0, 30000)
        self.assertEqual(at_30k.risk_level, RiskLevel.SEVERE.value)
        self.assertFalse(at_30k.load_adjusted)

        over_30k = assess_checkpoint_risk(45.0, 0, 0, 30001)
        self.assertEqual(over_30k.risk_level, RiskLevel.NO_TRAVEL.value)
        self.assertTrue(over_30k.load_adjusted)

        # Wind >= 55 mph is No Travel regardless of empty load (0 lb)
        empty_extreme = assess_checkpoint_risk(55.0, 0, 0, 0)
        self.assertEqual(empty_extreme.risk_level, RiskLevel.NO_TRAVEL.value)

    def test_worst_hazard_dominates(self):
        rain_no_travel = assess_checkpoint_risk(10.0, 1.25, 0.0, 25000)
        self.assertEqual(rain_no_travel.risk_level, RiskLevel.NO_TRAVEL.value)
        self.assertEqual(rain_no_travel.wind_risk, RiskLevel.LOW.value)
        self.assertEqual(rain_no_travel.rain_risk, RiskLevel.NO_TRAVEL.value)

    def test_summarize_route_risk(self):
        checkpoints = [
            {"distance_from_start_miles": 0, "risk_level": "Low", "risk_score": 1},
            {"distance_from_start_miles": 50, "risk_level": "High", "risk_score": 3},
            {"distance_from_start_miles": 100, "risk_level": "Severe", "risk_score": 4},
        ]
        summary = summarize_route_risk(checkpoints, 100.0, 50.0)
        self.assertEqual(summary["low_miles"], 25.0)
        self.assertEqual(summary["high_miles"], 50.0)
        self.assertEqual(summary["severe_miles"], 25.0)
        self.assertEqual(summary["max_risk_level"], "Severe")
