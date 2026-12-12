"""Achievement catalog & automatic unlocking service."""

from __future__ import annotations

from apps.accounts.models import Achievement, PlayerAchievement, PlayerProfile

ACHIEVEMENT_DEFINITIONS = [
    ("first_match", "Arena Debut", "Complete your first online PathClash match.", "matches", "swords"),
    ("first_win", "First Victory", "Win an online PathClash match.", "matches", "trophy"),
    ("five_wins", "Path Strategist", "Reach 5 online match victories.", "matches", "crown"),
    ("ranked_competitor", "Ranked Contender", "Complete a match in Ranked Arena.", "ranked", "shield"),
    ("gold_division", "Gold Tactician", "Reach 1250 Elo rating in Ranked Arena.", "ranked", "sparkles"),
    ("first_puzzle", "Puzzle Breaker", "Solve your first tactical puzzle.", "puzzles", "puzzle"),
    ("puzzle_streak_3", "Tactical Momentum", "Reach a 3-day Daily Challenge streak.", "puzzles", "flame"),
    ("four_player_victor", "Four-Corner Victor", "Win a Four-Player Arena online match.", "matches", "users"),
    ("tournament_entrant", "Tournament Competitor", "Enter a PathClash free-entry tournament.", "tournaments", "medal"),
    ("tournament_champion", "Tournament Champion", "Win first place in a PathClash tournament.", "tournaments", "award"),
]


def ensure_achievement_catalog() -> None:
    for code, title, description, category, icon in ACHIEVEMENT_DEFINITIONS:
        Achievement.objects.get_or_create(
            code=code,
            defaults={"title": title, "description": description, "category": category, "icon": icon},
        )


def award_achievement(profile: PlayerProfile, code: str) -> None:
    ensure_achievement_catalog()
    ach = Achievement.objects.filter(code=code).first()
    if ach:
        PlayerAchievement.objects.get_or_create(player=profile, achievement=ach)


def evaluate_match_achievements(profile: PlayerProfile, mode: str, won: bool) -> None:
    award_achievement(profile, "first_match")
    if won:
        award_achievement(profile, "first_win")
    if profile.wins >= 5:
        award_achievement(profile, "five_wins")
    if mode == "ranked":
        award_achievement(profile, "ranked_competitor")
    if mode == "four_player" and won:
        award_achievement(profile, "four_player_victor")
    if profile.elo_rating >= 1250:
        award_achievement(profile, "gold_division")
