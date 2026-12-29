"""The published outlook, and what the chatbot is allowed to say from it."""

import json
from types import SimpleNamespace

import numpy as np
import pytest
from langchain_core.messages import AIMessage

from api.chatbot import agent, forecast
from models_v2 import season_outlook
from models_v2.season_outlook import play


def _season(ahead=1, spread=(0.6, 0.6)):
    grid = [("ace", "fast", 2.0, 0.5), ("mate", "fast", 2.0, 0.0), ("star", "mid", 1.0, 0.8),
            ("steady", "mid", 1.0, 0.1), ("rookie", "slow", 0.0, 0.0), ("veteran", "slow", 0.0, 0.2)]
    season = {
        "races": 10, "seasons_ahead": ahead, "spread": spread, "team_banked": {},
        "drivers": [dict(driver_id=d, team=t, team_score=a, driver_score=b, banked=0.0) for d, t, a, b in grid],
        "track_record": {"tested": 9, "favourite_won": 5},
    }
    return {**season, "outcome": play(season)}


@pytest.fixture
def outlook(monkeypatch):
    names = ["ace", "mate", "star", "steady", "rookie", "veteran"]
    data = {
        "model_version": "t", "data_through": "2026_23", "next_race": None,
        "names": {d: {"name": f"{d.title()} Pérez" if d == "star" else d.title(), "code": d[:3].upper()} for d in names},
        "team_names": {"fast": "Fast", "mid": "Mid", "slow": "Slow"},
        "seasons": {"2027": _season(1), "2028": _season(2, (1.0, 0.6))},
    }
    monkeypatch.setattr(forecast, "load", lambda: data)
    return data


def test_chances_add_up_and_repeat():
    season = _season()
    assert sum(d["title"] for d in season["outcome"]["drivers"]) == pytest.approx(1, abs=0.001)
    assert sum(d["win_a_race"] for d in season["outcome"]["drivers"]) == pytest.approx(1, abs=0.001)
    assert play(season) == season["outcome"]


def test_more_uncertainty_means_a_less_certain_favourite():
    sure, unsure = _season(spread=(0.0, 0.0)), _season(spread=(1.5, 1.0))
    assert sure["outcome"]["drivers"][0]["title"] > unsure["outcome"]["drivers"][0]["title"]


def test_banked_points_count():
    season = _season(0)
    season["drivers"][4]["banked"] = 1000.0
    assert play(season)["drivers"][0]["driver_id"] == "rookie"


def test_future_races_do_not_change_what_was_known(monkeypatch):
    rows = [(y * 100 + r, y, d, t) for y in (2020, 2021) for r in (1, 2, 3)
            for d, t in (("ace", "fast"), ("star", "mid"), ("rookie", "slow"))]
    import pandas as pd
    from features.fast_features import states_from_tables

    def states(last_order):
        res = pd.DataFrame(rows, columns=["seq", "year", "driver_id", "constructor_id"])
        res["race_id"] = res["year"].astype(str) + "_" + (res["seq"] % 100).astype(str)
        res["position"] = [last_order[i % 3] if s == 202103 else i % 3 + 1 for i, s in enumerate(res["seq"])]
        res = res.assign(grid=1, status="Finished", points=0)
        races = res.drop_duplicates("race_id")[["race_id", "year", "seq"]].assign(
            circuit_id="x", race_date="", round=lambda d: d["seq"] % 100)
        empty = pd.DataFrame(columns=["race_id"])
        return states_from_tables({"races": races, "results": res.drop(columns=["seq", "year"]),
                                   "quali": empty, "weather": empty})

    entries = pd.DataFrame({"driver_id": ["ace", "star", "rookie"], "team": ["fast", "mid", "slow"]})
    seen = []
    for order in ([1, 2, 3], [3, 2, 1]):
        monkeypatch.setattr(season_outlook, "_states", lambda s=states(order): s)
        seen.append(season_outlook.state_at(202102, entries))
    np.testing.assert_allclose(seen[0][season_outlook.COLS], seen[1][season_outlook.COLS])


def test_answer_carries_label_and_confidence(outlook):
    text = forecast.season_text(2027)
    assert "round 23 of 2026" in text and "Confidence: MEDIUM" in text and "5 times" in text


def test_too_far_ahead_gives_no_number(outlook):
    assert "%" not in forecast.season_text(2031)


def test_names_match_without_accents_or_by_code(outlook):
    assert [forecast._driver(outlook, q) for q in ("Perez", "DRV_STA", "ACE", "nobody")] == ["star", "star", "ace", None]


def test_a_move_never_leaves_three_cars_in_a_team(outlook):
    moved = forecast._swap_seats(outlook["seasons"]["2027"]["drivers"], {"star": "fast"})
    assert moved == {"star": "fast", "mate": "mid"}
    assert "Mate moves to Mid" in forecast.season_text(2027, moves={"star": "Fast"})


def test_unknown_what_if_is_refused(outlook):
    assert "%" not in forecast.season_text(2027, moves={"Senna": "Fast"})


def test_spots_percentages_that_were_not_forecast():
    assert forecast.unsupported_percentages("26% now, 40 percent later", "26%; under 1%") == {40.0}


# ── Agent, with the language model replaced by a script ───────────────────

@pytest.fixture
def scripted(outlook, monkeypatch):
    calls = []

    def think(messages):
        calls.append(messages)
        if messages[-1].type == "tool":
            return AIMessage(content="done")
        return AIMessage(content="", tool_calls=[
            {"name": "get_season_forecast", "args": {"season": 2027}, "id": f"c{len(calls)}"}])

    def write(messages):
        system = messages[0]["content"]
        if "formatting agent" in system:
            return AIMessage(content=json.dumps({"text_response": llm.reply, "metadata": {"entities": []}}))
        return AIMessage(content='{"intent": "forecast"}' if "extraction" in system else '{"passed": true}')

    llm = SimpleNamespace(reply="Ace leads.", calls=calls)
    monkeypatch.setattr(agent, "api_key", "test")
    monkeypatch.setattr(agent, "llm_with_tools", SimpleNamespace(invoke=think))
    monkeypatch.setattr(agent, "structured_llm", SimpleNamespace(invoke=write))
    agent._saved.clear()
    agent._threads.clear()
    return llm


QUESTION = "Who will win the title in 2027?"


def test_same_question_is_answered_once_until_a_new_race(scripted, outlook):
    first = agent.chat_with_agent(QUESTION, "a1")
    used = len(scripted.calls)
    assert first["text_response"] == "Ace leads."
    assert agent.chat_with_agent("who will win the title in  2027", "a2") == first
    assert len(scripted.calls) == used
    outlook["data_through"] = "2027_1"
    agent.chat_with_agent(QUESTION, "a3")
    assert len(scripted.calls) > used


def test_a_follow_up_to_a_saved_answer_keeps_its_context(scripted):
    agent.chat_with_agent(QUESTION, "b1")
    agent.chat_with_agent(QUESTION, "b2")
    agent.chat_with_agent("And why?", "b2")
    assert QUESTION in [m.content for m in scripted.calls[-2][1:]]


def test_the_checker_sees_what_a_follow_up_refers_to(scripted, monkeypatch):
    agent.chat_with_agent(QUESTION, "g1")
    prompts, write = [], agent.structured_llm.invoke
    monkeypatch.setattr(agent, "structured_llm", SimpleNamespace(
        invoke=lambda m: prompts.append(m[-1]["content"] if isinstance(m[-1], dict) else "") or write(m)))
    monkeypatch.setattr(agent, "llm_with_tools", SimpleNamespace(invoke=lambda m: AIMessage(content="Not very.")))
    agent.chat_with_agent("How sure are you about that?", "g1")
    check = next(p for p in prompts if "Proposed answer" in p)
    assert "Ace leads." in check.split("Proposed answer")[0]


@pytest.mark.parametrize("opening_was_saved", [False, True])
def test_a_follow_up_may_quote_the_forecast_before_it(scripted, monkeypatch, opening_was_saved):
    if opening_was_saved:
        scripted.reply = forecast.season_text(2027)
        agent.chat_with_agent(QUESTION, "i0")
    agent.chat_with_agent(QUESTION, "i1")
    old = forecast.unsupported_percentages(forecast.season_text(2027), forecast.season_text(2028))
    monkeypatch.setattr(agent, "llm_with_tools", SimpleNamespace(invoke=lambda m: AIMessage(content="done")
        if m[-1].type == "tool" else AIMessage(content="", tool_calls=[
            {"name": "get_season_forecast", "args": {"season": 2028}, "id": "x"}])))
    scripted.reply = f"In 2027 it was {max(old):g}%."
    assert agent.chat_with_agent("And in 2028?", "i1")["text_response"] == scripted.reply


def test_backup_model_accepts_tool_calls_made_by_another_model():
    call = AIMessage(content="", tool_calls=[{"name": "get_season_forecast", "args": {}, "id": "x"}])
    payload = agent.Gemini(model="m", api_key="test")._get_request_payload([call])
    assert payload["messages"][0]["tool_calls"][0]["extra_content"]["google"]["thought_signature"]


def test_history_is_cut_between_turns(scripted):
    for question in (QUESTION, "And in 2028?", "And why?"):
        agent.chat_with_agent(question, "j1")
    history = scripted.calls[-1][1:]
    assert history[0].content == "And in 2028?"
    assert [m.content for m in history if m.type == "human"] == ["And in 2028?", "And why?"]


def test_internal_codes_are_not_shown(scripted):
    scripted.reply = "Ace (DRV_ACE) leads."
    assert agent.chat_with_agent(QUESTION, "h1")["text_response"] == "Ace leads."


def test_visitors_do_not_share_a_conversation(scripted):
    agent.chat_with_agent("What if Ace retired from the next season?", "c1")
    agent.chat_with_agent(QUESTION, "c2")
    assert not any("retired" in str(m.content) for m in scripted.calls[-1][1:])


def test_an_invented_percentage_is_replaced_by_the_forecast(scripted):
    scripted.reply = "Ace has a 97.3% chance."
    text = agent.chat_with_agent(QUESTION, "d1")["text_response"]
    assert "97.3" not in text and "Confidence: MEDIUM" in text


def test_old_conversations_are_dropped(scripted, monkeypatch):
    monkeypatch.setattr(agent, "MAX_THREADS", 1)
    agent.chat_with_agent(QUESTION, "e1")
    agent.chat_with_agent("And in 2028?", "e2")
    assert not agent.agent_app.get_state({"configurable": {"thread_id": "e1"}}).values


def test_forecast_survives_a_language_model_outage(scripted, monkeypatch):
    def down(_):
        raise RuntimeError("key expired")
    monkeypatch.setattr(agent, "llm_with_tools", SimpleNamespace(invoke=down))
    monkeypatch.setattr(agent, "structured_llm", SimpleNamespace(invoke=down))
    text = agent.chat_with_agent("Who will win the title in 2028?", "f1")["text_response"]
    assert "Forecast for the 2028 season" in text
    assert "key expired" not in agent.chat_with_agent("Tell me about Leclerc", "f2")["text_response"]
    assert not agent._saved  # a stopgap answer is not kept
