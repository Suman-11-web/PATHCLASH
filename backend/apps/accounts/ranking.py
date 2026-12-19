"""Pro-Max Ranked Rating Engine: Dynamic ELO, Placement Calibration, All-Modes Weights,
Momentum/Streak Bonuses, Tactical Margin, Daily First-Win Boost, Demotion Shield & Clash RP."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, Optional

from django.utils import timezone

from .models import PlayerProfile, RatingHistory

DIVISION_FLOORS = (
    (1900, "grandmaster"),
    (1700, "diamond"),
    (1500, "platinum"),
    (1300, "gold"),
    (1100, "silver"),
    (0, "bronze"),
)

BOT_ELO_CAP = 1550
BOT_BASE_RATINGS: Dict[str, int] = {
    "beginner": 950,
    "easy": 1000,
    "casual": 1080,
    "medium": 1250,
    "intermediate": 1280,
    "advanced": 1450,
    "hard": 1500,
    "expert": 1600,
}
BOT_PERSONALITY_BONUS: Dict[str, int] = {
    "balanced": 0,
    "sprinter": 50,
    "architect": 120,
    "tactician": 150,
}

MODE_WEIGHTS: Dict[str, float] = {
    "ranked": 1.0,
    "tournament": 1.25,
    "quick": 0.5,
    "friend": 0.5,
    "four_player": 0.75,
    "bot_gauntlet": 0.65,
}

MODE_RP_TABLE: Dict[str, tuple[int, int, int]] = {
    # (win_rp, draw_rp, loss_rp)
    "ranked": (45, 22, 12),
    "tournament": (60, 28, 15),
    "quick": (30, 15, 8),
    "friend": (25, 12, 6),
    "four_player": (40, 18, 10),
    "bot_gauntlet": (25, 10, 5),
}


def division_floor_for(elo: int) -> int:
    for floor, _ in DIVISION_FLOORS:
        if elo >= floor:
            return floor
    return 0


def adaptive_k_factor(elo: int, rated_games_played: int) -> tuple[int, bool]:
    """Returns (k_factor, is_placement)."""
    if rated_games_played < 5:
        return 64, True
    if rated_games_played < 15:
        return 40, False
    if elo >= 1700:
        return 24, False
    return 32, False


def bot_opponent_rating(difficulty: str, personality: str = "balanced") -> int:
    diff = (difficulty or "medium").strip().lower()
    pers = (personality or "balanced").strip().lower()
    base = BOT_BASE_RATINGS.get(diff, 1250)
    bonus = BOT_PERSONALITY_BONUS.get(pers, 0) if diff in ("medium", "hard") else 0
    return min(1650, base + bonus)


@dataclass
class RatingOutcome:
    rating_before: int
    rating_after: int
    delta: int
    rp_delta: int
    breakdown: Dict[str, Any]


def apply_promax_rating_update(
    profile: PlayerProfile,
    *,
    match_id,
    opponent_rating: int,
    score: float,  # 1.0 win, 0.5 draw, 0.0 loss
    mode: str,
    ply: int = 0,
    walls_remaining: int = 0,
    allow_elo_change: bool = True,
    casual_cap: Optional[int] = None,
    elo_ceiling: Optional[int] = None,
    is_four_player: bool = False,
) -> RatingOutcome:
    """Computes and applies Pro-Max ELO + Clash RP to `profile` (mutates profile, caller saves)."""
    now = timezone.now()
    today = now.date()
    r_before = profile.elo_rating
    prev_floor = division_floor_for(r_before)

    # Update W/L/D form & streak first
    form_char = "W" if score >= 0.99 else ("D" if score >= 0.49 else "L")
    recent = list(profile.recent_form or [])
    recent.append(form_char)
    profile.recent_form = recent[-5:]

    if score >= 0.99:
        profile.current_streak = profile.current_streak + 1 if profile.current_streak > 0 else 1
        profile.best_win_streak = max(profile.best_win_streak, profile.current_streak)
    elif score <= 0.01:
        profile.current_streak = profile.current_streak - 1 if profile.current_streak < 0 else -1
    else:
        profile.current_streak = 0

    # Clash RP (Season Points) — always earned for completing a match
    win_rp, draw_rp, loss_rp = MODE_RP_TABLE.get(mode, (30, 15, 8))
    rp_delta = win_rp if score >= 0.99 else (draw_rp if score >= 0.49 else loss_rp)
    if score >= 0.99 and profile.current_streak >= 3:
        rp_delta += min(15, profile.current_streak * 2)
    profile.clash_rp += rp_delta

    k_factor, is_placement = adaptive_k_factor(r_before, profile.rated_games_played)
    mode_weight = MODE_WEIGHTS.get(mode, 1.0)

    if not allow_elo_change:
        breakdown = {
            "mode": mode,
            "mode_weight": 0.0,
            "k_factor": k_factor,
            "is_placement": is_placement,
            "base_delta": 0,
            "upset_bonus": 0,
            "streak_bonus": 0,
            "dominant_bonus": 0,
            "daily_bonus": 0,
            "shield_saved": False,
            "promoted": False,
            "bot_capped": False,
            "rp_delta": rp_delta,
            "note": "Daily rematch limit reached — Clash RP awarded",
        }
        return RatingOutcome(r_before, r_before, 0, rp_delta, breakdown)

    # Expected score & base delta
    expected = 1.0 / (1.0 + 10 ** ((opponent_rating - r_before) / 400.0))
    if is_four_player:
        # 4P FFA: +24 scale for 1st, -8 scale for 2nd-4th adjusted by table rating
        if score >= 0.99:
            raw_base = 24.0 * (1.0 + max(-0.35, min(0.5, (opponent_rating - r_before) / 400.0)))
        elif score >= 0.49:
            raw_base = 4.0
        else:
            raw_base = -8.0 * (1.0 + max(-0.35, min(0.5, (r_before - opponent_rating) / 400.0)))
        base_delta = round(raw_base)
    else:
        raw_base = k_factor * (score - expected) * mode_weight
        base_delta = round(raw_base)

    if casual_cap is not None:
        base_delta = max(-casual_cap, min(casual_cap, base_delta))

    # Guarantee every win gets at least +1 base and every loss loses at least -1 base
    if score >= 0.99 and base_delta < 1:
        base_delta = 1
    elif score <= 0.01 and base_delta > -1:
        base_delta = -1

    # Upset Multiplier
    upset_bonus = 0
    rating_gap = opponent_rating - r_before
    if score >= 0.99 and rating_gap >= 40:
        upset_bonus = min(10, round((rating_gap / 45.0) * mode_weight))
    elif score <= 0.01 and rating_gap >= 60:
        # Soften loss against much stronger opponent (never turns loss into gain)
        soften = min(5, round((rating_gap / 80.0) * mode_weight))
        upset_bonus = min(soften, max(0, abs(base_delta) - 1))

    # Momentum / Win-Streak Bonus (3+ wins in a row)
    streak_bonus = 0
    if score >= 0.99 and profile.current_streak >= 3:
        if profile.current_streak >= 8:
            streak_bonus = 8
        elif profile.current_streak >= 5:
            streak_bonus = 5
        else:
            streak_bonus = 3
        if mode_weight < 1.0:
            streak_bonus = max(1, round(streak_bonus * mode_weight))

    # Tactical Margin ("Dominant Victory") Bonus (requires ply >= 6 so instant resigns don't farm)
    dominant_bonus = 0
    if score >= 0.99 and ply >= 6:
        if walls_remaining >= 3:
            dominant_bonus += 2
        if ply <= 25:
            dominant_bonus += 2
        if mode_weight < 1.0:
            dominant_bonus = min(2, dominant_bonus)

    # Daily First-Win Boost (+5 pts on first win of the day)
    daily_bonus = 0
    if score >= 0.99 and profile.last_daily_win_date != today:
        daily_bonus = 5
        profile.last_daily_win_date = today

    total_delta = base_delta + upset_bonus + streak_bonus + dominant_bonus + daily_bonus

    # Re-enforce strict win=positive / loss=negative direction before shields/caps
    if score >= 0.99 and total_delta < 1:
        total_delta = 1
    elif score <= 0.01 and total_delta > -1:
        total_delta = -1

    proposed_elo = max(100, r_before + total_delta)

    # Bot Gauntlet ELO ceiling (e.g. 1550) — cannot climb past cap via bots, but losses still deduct
    bot_capped = False
    if elo_ceiling is not None and score >= 0.99:
        if r_before >= elo_ceiling:
            proposed_elo = r_before
            bot_capped = True
        elif proposed_elo > elo_ceiling:
            proposed_elo = elo_ceiling
            bot_capped = True

    # Demotion Shield (protects against dropping below Gold/Platinum/Diamond/GM floor)
    shield_saved = False
    if score <= 0.01 and prev_floor >= 1300 and proposed_elo < prev_floor:
        if profile.demotion_shield_games > 0:
            proposed_elo = prev_floor
            profile.demotion_shield_games -= 1
            shield_saved = True

    # Grant fresh 2-game Demotion Shield on Promotion into Gold (1300+) or higher
    new_floor = division_floor_for(proposed_elo)
    promoted = new_floor > prev_floor and new_floor >= 1300
    if promoted:
        profile.demotion_shield_games = 2

    final_delta = proposed_elo - r_before
    profile.elo_rating = proposed_elo
    profile.peak_rating = max(profile.peak_rating, proposed_elo)
    profile.rated_games_played += 1

    breakdown = {
        "mode": mode,
        "mode_weight": mode_weight,
        "k_factor": k_factor,
        "is_placement": is_placement,
        "placement_game": min(5, profile.rated_games_played) if is_placement else None,
        "base_delta": base_delta,
        "upset_bonus": upset_bonus,
        "streak_bonus": streak_bonus,
        "dominant_bonus": dominant_bonus,
        "daily_bonus": daily_bonus,
        "shield_saved": shield_saved,
        "shield_remaining": profile.demotion_shield_games,
        "promoted": promoted,
        "bot_capped": bot_capped,
        "rp_delta": rp_delta,
    }

    RatingHistory.objects.get_or_create(
        player=profile,
        match_id=match_id,
        defaults={
            "mode": mode,
            "rating_before": r_before,
            "rating_after": proposed_elo,
            "delta": final_delta,
            "rp_delta": rp_delta,
            "breakdown_json": breakdown,
        },
    )

    return RatingOutcome(
        rating_before=r_before,
        rating_after=proposed_elo,
        delta=final_delta,
        rp_delta=rp_delta,
        breakdown=breakdown,
    )
