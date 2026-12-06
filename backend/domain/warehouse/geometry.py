"""Placement calculations shared by setup and maintenance tools."""


def free_space(sections, width, height):
    for y in range(25, 736 - height, 20):
        for x in range(30, 1061 - width, 20):
            if not any(
                x < s["x"] + s["width"]
                and s["x"] < x + width
                and y < s["y"] + s["height"]
                and s["y"] < y + height
                for s in sections
            ):
                return {"x": x, "y": y}
    raise ValueError("Not enough map space. Move or resize areas before adding the container set.")
