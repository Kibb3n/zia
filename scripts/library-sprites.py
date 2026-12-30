#!/usr/bin/env python3
"""Draws the moving icons of Zia's own sections in Zen's Library.

    scripts/library-sprites.py

Zen plays a section's icon when it's clicked by running along a strip of 36
drawings, side by side, in 0.583s, then goes back to the first. This writes
such strips for Chats (icons/chat-sprite.svg) and Easels
(easel/icons/easel-sprite.svg), from the icons they stand still as. The first
and last drawings are the icon itself, so it starts and stops without a jump.
"""
import math
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FRAMES = 36
LENGTH = 583  # ms
CELL = 28


def bezier(x1, y1, x2, y2):
    """CSS's cubic-bezier()"""
    def at(a, b, s):
        return 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s**3

    def ease(x):
        if x <= 0 or x >= 1:
            return min(max(x, 0), 1)
        low, high = 0, 1
        for _ in range(40):
            mid = (low + high) / 2
            low, high = (mid, high) if at(x1, x2, mid) < x else (low, mid)
        return at(y1, y2, low)

    return ease


SPRING = bezier(0.3, 1.35, 0.5, 1)  # the address bar's chat button's
EASE = bezier(0.42, 0, 0.58, 1)


def part(ms, start, length):
    return min(max((ms - start) / length, 0), 1)


def num(value):
    return f"{round(value, 3):g}"


def path_of(icon):
    return re.search(r' d="([^"]+)"', (ROOT / icon).read_text()).group(1)


def length_of(path):
    """How long a line is, of the M and c commands Zia's are made of"""
    x = y = total = 0
    for command, rest in re.findall(r"([A-Za-z])([^A-Za-z]*)", path):
        n = [float(v) for v in re.findall(r"-?(?:\d+\.?\d*|\.\d+)", rest)]
        if command == "M":
            x, y = n
            continue
        if command not in "Cc" or len(n) % 6:
            raise ValueError(f"{command} isn't measured here")
        for i in range(0, len(n), 6):
            ox, oy = (x, y) if command == "c" else (0, 0)
            points = [(x, y)] + [(ox + n[i + k], oy + n[i + k + 1]) for k in (0, 2, 4)]
            last = (x, y)
            for step in range(1, 201):
                t = step / 200
                weights = ((1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t**3)
                now = tuple(sum(w * p[axis] for w, p in zip(weights, points)) for axis in (0, 1))
                total += math.dist(last, now)
                last = now
            x, y = points[3]
    return total


def strip(name, box, stroke, draw):
    cells = "".join(
        f'<svg x="{i * CELL}" width="{CELL}" height="{CELL}" viewBox="{box}">{draw(i * LENGTH / (FRAMES - 1))}</svg>' for i in range(FRAMES)
    )
    (ROOT / name).write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{FRAMES * CELL}" height="{CELL}" viewBox="0 0 {FRAMES * CELL} {CELL}" fill="none" '
        f'stroke="context-stroke" stroke-width="{stroke}" stroke-linecap="round" stroke-linejoin="round">{cells}</svg>\n'
    )


CHAT = path_of("icons/chat.svg")


def chat(ms):
    """The address bar's chat button as it opens: the bubble pops from its tail and three dots
    go up and down in turn, as someone typing. Here they go again, as the bubble rests empty."""
    dip = EASE(part(ms, 0, 70)) * (1 - SPRING(part(ms, 70, 340)))
    dots = ""
    for i in range(3):
        size = SPRING(part(ms, 70 + i * 45, 130)) * (1 - EASE(part(ms, 475 + i * 18, 72)))
        hop = EASE(1 - abs(2 * part(ms, 190 + i * 70, 190) - 1))
        if size > 0.01:
            dots += f'<circle cx="{num(12 + (i - 1) * 3.78)}" cy="{num(11.58 - 2.4 * hop)}" r="{num(1.25 * size)}" fill="context-stroke" stroke="none"/>'
    move = f' transform="translate(4.44 19.14) rotate({num(8 * dip)}) scale({num(1 - 0.22 * dip)}) translate(-4.44 -19.14)"' if abs(dip) > 0.0005 else ""
    return f'<g{move}><path d="{CHAT}"/>{dots}</g>'


EASEL = path_of("easel/icons/easel.svg")
LINE = length_of(EASEL)


def easel(ms):
    """The scribble drawn over again: a gap runs along it from its start, the old line going
    ahead of the gap and the new one coming after."""
    old = EASE(part(ms, 0, 400))
    new = EASE(part(ms, 110, LENGTH - 110))
    if old <= 0 or new >= 1:
        return f'<path d="{EASEL}"/>'
    lines = ""
    if new > 0.002:
        lines += f'<path stroke-dasharray="{num(new * LINE)} 99" d="{EASEL}"/>'
    if old < 0.998:
        lines += f'<path stroke-dasharray="{num((1 - old) * LINE)} 99" stroke-dashoffset="{num(-old * LINE)}" d="{EASEL}"/>'
    return lines


# (each box is the icon's own with the room round it that the Library gives it)
strip("icons/chat-sprite.svg", "-.209 -.209 24.418 24.418", 1.75, chat)
strip("easel/icons/easel-sprite.svg", "-.889 -.889 17.778 17.778", 1.5, easel)
