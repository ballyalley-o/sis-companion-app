"""Storeroom geometry is independent; persisted bin codes remain unchanged."""

import unittest
from pydantic import ValidationError
from domain.warehouse.schema import LayoutIn, SectionIn
from domain.warehouse.identity import layout_codes


class StoreroomLayoutTests(unittest.TestCase):
    def section(self, code, kind="rack", **changes):
        return dict(
            code=code,
            kind=kind,
            area="Storage",
            color="#123456",
            x=30,
            y=25,
            width=240,
            height=140,
            bays_per_level=[3, 2],
            **changes
        )

    def test_separate_views_allow_identical_coordinates(self):
        sections = [
            self.section("SEC1"),
            self.section("C01", "container"),
            self.section("STOREROOM", "storeroom"),
        ]
        layout = LayoutIn(title="Existing plan", expected_revision=4, sections=sections)
        self.assertEqual(layout.sections[2].x, 30)
        self.assertEqual(
            list(layout_codes([layout.sections[2].model_dump()])),
            [
                "STOREROOM-L1-B01",
                "STOREROOM-L1-B02",
                "STOREROOM-L1-B03",
                "STOREROOM-L2-B01",
                "STOREROOM-L2-B02",
            ],
        )

    def test_overlap_rejected_within_each_view(self):
        for kind, codes in [
            ("rack", ("SEC1", "SEC2")),
            ("container", ("C01", "C02")),
            ("storeroom", ("STORE1", "STORE2")),
        ]:
            with self.subTest(kind=kind), self.assertRaises(ValidationError):
                LayoutIn(
                    title="Overlap",
                    expected_revision=0,
                    sections=[self.section(code, kind) for code in codes],
                )
        with self.assertRaises(ValidationError):
            LayoutIn(
                title="Yard overlap",
                expected_revision=0,
                sections=[
                    self.section("C01", "container"),
                    {**self.section("YARD", "yard"), "bays_per_level": [3]},
                ],
            )

    def test_storeroom_bounds_and_global_identity_still_enforced(self):
        with self.assertRaises(ValidationError):
            SectionIn(**{**self.section("STORE", "storeroom"), "x": 1000})
        with self.assertRaises(ValidationError):
            LayoutIn(
                title="Duplicate",
                expected_revision=0,
                sections=[self.section("STORE", "storeroom"), self.section("STORE", "container")],
            )
        legacy = self.section("SEC1")
        del legacy["kind"]
        self.assertEqual(SectionIn(**legacy).kind, "rack")

    def test_setup_places_rooms_on_their_own_plan(self):
        from domain.warehouse.plan import build_setup_plan
        from domain.warehouse.schema import LayoutSetup

        full_rack = {**self.section("SEC1"), "x": 0, "y": 0, "width": 1060, "height": 735}
        current = {"configured": True, "title": "Packed warehouse", "sections": [full_rack]}
        plan = build_setup_plan(
            current, "QLD", LayoutSetup(expected_revision=1, include_storeroom=True)
        )
        rooms = [section for section in plan.sections if section.kind == "storeroom"]
        self.assertEqual(len(rooms), 2)
        self.assertEqual(rooms[0].x, 30)
        self.assertEqual(plan.sections[0].width, 1060)
