"""Supplied SIS reference plans; saved warehouse configuration remains authoritative."""

SIS_CONTAINER_IDS = [
    "C01",
    "C02",
    "C03",
    "S1C04",
    "GTC05",
    "S2C06",
    "GPC07",
    "C08",
    "C09",
    "C10",
    "TEMPC11",
    "TEMPC12",
    "MC13",
]


DEFAULT_SECTIONS = [
    {
        "code": "SEC1",
        "area": "Operations",
        "color": "#d6343b",
        "x": 30,
        "y": 25,
        "width": 1000,
        "height": 140,
        "orientation": "horizontal",
        "bays_per_level": [15, 15, 15, 15],
        "aisle": "Main cross aisle",
    },
    {
        "code": "SEC2",
        "area": "Consumables",
        "color": "#c86708",
        "x": 910,
        "y": 185,
        "width": 120,
        "height": 320,
        "orientation": "vertical",
        "bays_per_level": [6, 6],
        "aisle": "Rack access",
    },
    {
        "code": "SEC3",
        "area": "Consumables",
        "color": "#2865df",
        "x": 735,
        "y": 535,
        "width": 295,
        "height": 170,
        "orientation": "horizontal",
        "bays_per_level": [12, 12, 12, 12],
        "aisle": "Lower cross aisle",
    },
    {
        "code": "SEC4",
        "area": "Consumables",
        "color": "#128153",
        "x": 30,
        "y": 535,
        "width": 680,
        "height": 170,
        "orientation": "horizontal",
        "bays_per_level": [10, 6, 14, 14],
        "first_bay_per_level": [5, 5, 1, 1],
        "spanning_bays": [{"level": 1, "bay": bay, "span": 2} for bay in range(11, 15)],
        "aisle": "Lower cross aisle",
    },
]

PHOTO_POSITION = {
    "C01": (30, 180, 45, 140),
    "C02": (80, 180, 45, 140),
    "C03": (170, 180, 45, 140),
    "S1C04": (220, 180, 45, 140),
    "GTC05": (270, 180, 45, 140),
    "S2C06": (320, 180, 45, 140),
    "GPC07": (370, 180, 45, 140),
    "C08": (420, 180, 45, 140),
    "C09": (470, 180, 45, 140),
    "C10": (620, 180, 105, 80),
    "TEMPC11": (800, 180, 45, 140),
    "TEMPC12": (850, 180, 45, 140),
    "MC13": (940, 180, 90, 80),
    "YARD": (30, 420, 1000, 180),
}


STOREROOM_LOCATIONS = [
    {"code": "STOREROOM-SHELF", "name": "Storeroom · Shelf"},
    {"code": "STOREROOM-STOCK", "name": "Storeroom · Stock storage"},
]
