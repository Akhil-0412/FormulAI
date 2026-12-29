"""
ParcFermé AI — LangGraph Agent with Query Understanding Layer.

Architecture:

    START
      ↓
    query_understanding  (LLM entity extraction + local scoring)
      ↓
    confidence_gate  (conditional router)
      ├─ ≥ 0.85  →  agent  (LLM + tool calls)
      ├─ 0.50–0.84  →  clarification  (targeted question)
      └─ < 0.50  →  rephrase  (request more detail)
           ↓                        ↓
         [tools ←→ agent]    generate_json
           ↓
         answer_validator
           ├─ pass  →  generate_json
           └─ fail  →  clarification
                          ↓
                       generate_json
                          ↓
                         END
"""

import os
import datetime
import json
import logging
import re
from collections import OrderedDict
from typing import Annotated, Dict, Any, List, TypedDict, Optional

from dotenv import load_dotenv
from pydantic import BaseModel, Field

from langchain_openai import ChatOpenAI
from langchain_core.messages import BaseMessage, AIMessage, HumanMessage
from langchain_core.prompts import ChatPromptTemplate
from langgraph.graph import StateGraph, START, END
from langgraph.graph.message import add_messages
from langgraph.prebuilt import ToolNode
from langgraph.checkpoint.memory import MemorySaver

from api.chatbot import forecast
from api.chatbot.tools import (
    get_2026_driver_lineup,
    get_2026_regulations,
    get_recent_champions,
    get_driver_stats,
    get_next_race_forecast,
    get_season_forecast,
)
from api.chatbot.query_understanding import (
    analyze_query,
    detect_intent,
    extract_entities_local,
    build_enhanced_query,
    build_clarification,
    build_validation_prompt,
    parse_validation_result,
    parse_llm_extraction,
    EXTRACTION_SYSTEM_PROMPT,
    VALIDATION_SYSTEM_PROMPT,
    build_llm_extraction_prompt,
    HIGH_CONFIDENCE,
    MEDIUM_CONFIDENCE,
)

load_dotenv()
logger = logging.getLogger(__name__)


# ── Output schema ──────────────────────────────────────────────────────
class ChatResponseOutput(BaseModel):
    """F1 Strategic Intelligence Engine output schema."""
    text_response: str = Field(description="The conversational text answer.")
    metadata: Dict[str, Any] = Field(
        description="Must include 'timestamp', 'session', and 'entities' (list of IDs like DRV_HAM)."
    )
    visualizations: List[Dict[str, Any]] = Field(
        default_factory=list,
        description="List of chart or map configs (e.g. LineChart, BarChart, TrackMap).",
    )
    tables: List[Dict[str, Any]] = Field(
        default_factory=list,
        description="List of tables with 'title', 'headers', and 'rows'.",
    )


# ── State ──────────────────────────────────────────────────────────────
class State(TypedDict):
    messages: Annotated[list[BaseMessage], add_messages]
    # Query understanding output (populated by query_understanding node)
    query_analysis: Optional[Dict[str, Any]]
    # Cross-turn entity memory (persisted via MemorySaver checkpointer)
    resolved_entities: Optional[List[Dict[str, Any]]]
    # Original user prompt (preserved for validation)
    original_prompt: Optional[str]


# ── LLM + Tools ────────────────────────────────────────────────────────
tools = [
    get_2026_driver_lineup,
    get_2026_regulations,
    get_recent_champions,
    get_driver_stats,
    get_next_race_forecast,
    get_season_forecast,
]

api_key = os.environ.get("TOKEN_ROUTER_KEY", "").strip()
os.environ["OPENAI_API_KEY"] = api_key

gemini_key = os.environ.get("GOOGLE_API_KEY", "").strip()


class Gemini(ChatOpenAI):
    """Gemini through its OpenAI-style address."""

    def _get_request_payload(self, *args, **kwargs):
        # Gemini 3 refuses past tool calls without a "thought signature", which langchain drops
        # and DeepSeek never had. This is the stand-in value it accepts instead.
        payload = super()._get_request_payload(*args, **kwargs)
        for message in payload["messages"]:
            for call in message.get("tool_calls") or []:
                call["extra_content"] = {"google": {"thought_signature": "skip_thought_signature_validator"}}
        return payload


llm = ChatOpenAI(
    model="deepseek/deepseek-v4.1-flash-1214-free",
    temperature=0,
    api_key=api_key,
    base_url="https://api.tokenrouter.com/v1",
    timeout=60,
    max_retries=0 if gemini_key else 2,  # with a backup, switch instead of retrying
)
llm_with_tools = llm.bind_tools(tools)
structured_llm = llm.bind(response_format={"type": "json_object"})

if gemini_key:  # answers when TokenRouter fails
    backup = Gemini(
        model="gemini-3.5-flash-lite",
        temperature=0,
        api_key=gemini_key,
        base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
        timeout=60,
    )
    llm_with_tools = llm_with_tools.with_fallbacks([backup.bind_tools(tools)])
    structured_llm = structured_llm.with_fallbacks([backup.bind(response_format={"type": "json_object"})])


# ═══════════════════════════════════════════════════════════════════════
#  NODE 1: QUERY UNDERSTANDING
# ═══════════════════════════════════════════════════════════════════════

def query_understanding(state: State):
    """
    Extract intent + entities via LLM, score confidence, decide routing.
    Uses conversation memory for pronoun resolution.
    """
    messages = state["messages"]
    # Find the latest human message
    user_msg = ""
    for m in reversed(messages):
        if isinstance(m, HumanMessage) or getattr(m, "type", "") == "human":
            user_msg = m.content if hasattr(m, "content") else str(m)
            break

    if not user_msg:
        # Fallback: treat entire last message as the prompt
        user_msg = str(messages[-1].content) if messages else ""

    # Retrieve cross-turn entity memory
    conv_entities = state.get("resolved_entities") or []

    # ── LLM-powered extraction ──────────────────────────────────────
    llm_result = None
    try:
        extraction_prompt = build_llm_extraction_prompt(user_msg, conv_entities)
        extraction_response = structured_llm.invoke([
            {"role": "system", "content": EXTRACTION_SYSTEM_PROMPT},
            {"role": "user", "content": extraction_prompt},
        ])
        llm_result = parse_llm_extraction(extraction_response.content)
    except Exception as e:
        logger.warning("LLM extraction failed, falling back to local: %s", e)

    # ── Run full analysis pipeline ──────────────────────────────────
    analysis = analyze_query(
        user_prompt=user_msg,
        conversation_entities=conv_entities,
        llm_extraction=llm_result,
    )

    # ── Update cross-turn entity memory ─────────────────────────────
    new_entities = list(conv_entities)  # copy
    for d in analysis["entities"].get("drivers", []):
        # Avoid duplicates
        if not any(e.get("id") == d["id"] for e in new_entities):
            new_entities.append(d)
    # Keep last 10 entities to avoid unbounded growth
    new_entities = new_entities[-10:]

    return {
        "query_analysis": analysis,
        "resolved_entities": new_entities,
        "original_prompt": user_msg,
    }


# ═══════════════════════════════════════════════════════════════════════
#  NODE 2: CONFIDENCE GATE (conditional edge)
# ═══════════════════════════════════════════════════════════════════════

def confidence_gate(state: State):
    """Route based on confidence score."""
    analysis = state.get("query_analysis") or {}
    confidence = analysis.get("confidence", 0.0)

    if confidence >= HIGH_CONFIDENCE:
        return "agent"
    elif confidence >= MEDIUM_CONFIDENCE:
        return "clarification"
    else:
        return "rephrase"


# ═══════════════════════════════════════════════════════════════════════
#  NODE 3a: CLARIFICATION (medium confidence)
# ═══════════════════════════════════════════════════════════════════════

def clarification_node(state: State):
    """Return a targeted clarification — no LLM call needed."""
    analysis = state.get("query_analysis") or {}
    msg = analysis.get("clarification_message") or (
        "I need more details to answer accurately. "
        "Could you specify the drivers, Grand Prix, or session?"
    )
    return {
        "messages": [AIMessage(content=msg, name="clarification")],
    }


# ═══════════════════════════════════════════════════════════════════════
#  NODE 3b: REPHRASE (low confidence)
# ═══════════════════════════════════════════════════════════════════════

def rephrase_node(state: State):
    """Return a rephrase request — no LLM call needed."""
    analysis = state.get("query_analysis") or {}
    issues = analysis.get("issues", [])
    reason = issues[0] if issues else "Your query is too ambiguous for me to process."

    msg = (
        f"I'm not confident I understand your question. {reason}\n\n"
        "Please rephrase with more specific details. For example:\n"
        "- Name the drivers, teams, or Grand Prix\n"
        "- Specify the session (Qualifying, Race)\n"
        '- Example: "Compare Hamilton vs Verstappen at Monza qualifying"'
    )
    return {
        "messages": [AIMessage(content=msg, name="rephrase")],
    }


# ═══════════════════════════════════════════════════════════════════════
#  NODE 4: AGENT (main reasoning + tool use)
# ═══════════════════════════════════════════════════════════════════════

AGENT_SYSTEM_PROMPT = """\
You are the F1 Strategic Intelligence Engine (ParcFermé AI).
You have access to tools providing 2026 driver lineups, regulations, history, and forecasts of future races and seasons.

BEFORE ANSWERING, follow these rules strictly:

1. Use the Enhanced Query (EQ) provided below — it contains resolved entities and intent.
2. Never invent missing driver names, races, sessions, or telemetry values.
3. Never fabricate speed, braking, lap-time, or corner data that did not come from a tool.
4. If the EQ says two entities are the same driver, DO NOT compare them — the clarification node already handled this.
5. You have no telemetry, tyre or lap-time data. If asked for it, say so; never draw a chart or map of it.
6. If the user asks generally "Tell me about X", use `get_driver_stats`. Do NOT generate map/chart visualizations unless explicitly requested.
7. Put entity IDs in brackets after the name, e.g. Lewis Hamilton (DRV_HAM), so the formatter can extract them.
8. Answer ONLY what the user asked. Do not add unrequested information. \
Format with short paragraphs, **bold** and "- " lists only: the page cannot show tables or headings.
9. Include uncertainty explicitly instead of guessing. Say "I don't have data on X" rather than making it up.
10. Define any specialized F1 terms you use (X-Mode, Z-Mode, DRS, MGU-H, etc.).
11. For anything about the future, call `get_next_race_forecast` or `get_season_forecast` and explain what it returns. \
Copy its percentages exactly, never estimate, add up or adjust one, and always give its confidence level (when it has one) \
and the race its data runs through. If it has no forecast, say that.

{enhanced_query}
"""


def call_model(state: State):
    """Main agent LLM call with Enhanced Query injected."""
    analysis = state.get("query_analysis") or {}
    eq = analysis.get("enhanced_query") or ""

    system_prompt = AGENT_SYSTEM_PROMPT.format(
        enhanced_query=f"--- Enhanced Query ---\n{eq}" if eq else ""
    )

    # Keep the last two turns whole: Gemini refuses history that starts halfway through one.
    turns = [0] + [i for i, m in enumerate(state["messages"]) if m.type == "human"]
    recent_messages = state["messages"][turns[-2]:]

    messages = [{"role": "system", "content": system_prompt}] + recent_messages
    response = llm_with_tools.invoke(messages)
    return {"messages": [response]}


# ═══════════════════════════════════════════════════════════════════════
#  NODE 5: TOOL ROUTING (conditional edge from agent)
# ═══════════════════════════════════════════════════════════════════════

tool_node = ToolNode(tools)


def should_continue(state: State):
    """Route: tools if tool_calls present, else answer_validator."""
    messages = state["messages"]
    last_message = messages[-1]
    if hasattr(last_message, "tool_calls") and last_message.tool_calls:
        return "tools"
    return "answer_validator"


# ═══════════════════════════════════════════════════════════════════════
#  NODE 6: ANSWER VALIDATOR
# ═══════════════════════════════════════════════════════════════════════

def _this_turn(messages: list) -> list:
    """Messages since the visitor's latest question."""
    last = max((i for i, m in enumerate(messages) if m.type == "human"), default=0)
    return messages[last:]


def answer_validator(state: State):
    """
    Validate the agent's answer against the original prompt.
    If validation fails, redirect to clarification with failure reason.
    """
    messages = state["messages"]
    analysis = state.get("query_analysis") or {}
    original = state.get("original_prompt") or ""

    # Without the tool results and the answers a follow-up refers to, the validator
    # cannot tell a sourced number from an invented one.
    turn = _this_turn(messages)
    known = messages[:-len(turn)][-6:] + turn[:-1]
    tool_results = "\n".join(str(m.content) for m in known if m.type in ("tool", "ai") and m.content)

    # Get the agent's proposed answer
    proposed = messages[-1].content if messages else ""

    try:
        validation_prompt = build_validation_prompt(
            original_prompt=original,
            intent=analysis.get("intent", "general"),
            entities=analysis.get("entities", {}),
            proposed_answer=proposed,
            tool_results=tool_results,
        )

        val_response = structured_llm.invoke([
            {"role": "system", "content": VALIDATION_SYSTEM_PROMPT},
            {"role": "user", "content": validation_prompt},
        ])

        result = parse_validation_result(val_response.content)

        if not result.get("passed", True):
            failures = result.get("failures", [])
            failure_reasons = "; ".join(
                f'{f["check"]}: {f["reason"]}' for f in failures
            )
            logger.warning("Answer validation failed: %s", failure_reasons)

            # Store validation failure info so clarification node can use it
            analysis["validation_failures"] = failures
            analysis["clarification_message"] = (
                f"I generated an answer but it didn't pass quality checks: "
                f"{failure_reasons}. Let me re-examine your question."
            )
            return {
                "query_analysis": analysis,
                "messages": [],  # Don't add the bad answer
            }

    except Exception as e:
        logger.warning("Answer validation LLM call failed, passing through: %s", e)

    # Validation passed — proceed as-is
    return {}


def validation_router(state: State):
    """Route after validation: pass → generate_json, fail → clarification."""
    analysis = state.get("query_analysis") or {}
    if analysis.get("validation_failures"):
        return "clarification"
    return "generate_json"


# ═══════════════════════════════════════════════════════════════════════
#  NODE 7: GENERATE JSON (format final response)
# ═══════════════════════════════════════════════════════════════════════

def generate_json(state: State):
    """Cast the final reasoning to the enforced JSON schema."""
    messages = state["messages"]
    analysis = state.get("query_analysis") or {}

    # Extract entity IDs for metadata
    entity_ids = [
        d["id"]
        for d in analysis.get("entities", {}).get("drivers", [])
    ]

    system_prompt = (
        "You are the ParcFermé formatting agent. Based on the conversation history, "
        "extract the final answer and structure it exactly as this JSON schema:\n"
        "{\n"
        '  "text_response": "The conversational text answer.",\n'
        '  "metadata": {"timestamp": "...", "session": "...", "entities": ' + json.dumps(entity_ids) + '},\n'
        '  "visualizations": [],\n'
        '  "tables": []\n'
        "}\n"
        "Provide only the JSON object, nothing else. Copy tables/visualizations directly from tool outputs if provided.\n"
        f"The current time is {datetime.datetime.utcnow().isoformat()}Z."
    )
    # Gemini refuses a conversation that ends with the assistant's own message.
    conv = [{"role": "system", "content": system_prompt}] + messages + [
        {"role": "user", "content": "Return the final answer above as the JSON object."}]
    result = structured_llm.invoke(conv)

    return {"messages": [AIMessage(content=result.content, name="final_json")]}


# ═══════════════════════════════════════════════════════════════════════
#  GRAPH ASSEMBLY
# ═══════════════════════════════════════════════════════════════════════

graph_builder = StateGraph(State)

# Nodes
graph_builder.add_node("query_understanding", query_understanding)
graph_builder.add_node("clarification", clarification_node)
graph_builder.add_node("rephrase", rephrase_node)
graph_builder.add_node("agent", call_model)
graph_builder.add_node("tools", tool_node)
graph_builder.add_node("answer_validator", answer_validator)
graph_builder.add_node("generate_json", generate_json)

# Edges
graph_builder.add_edge(START, "query_understanding")

graph_builder.add_conditional_edges(
    "query_understanding",
    confidence_gate,
    {
        "agent": "agent",
        "clarification": "clarification",
        "rephrase": "rephrase",
    },
)

graph_builder.add_conditional_edges(
    "agent",
    should_continue,
    {
        "tools": "tools",
        "answer_validator": "answer_validator",
    },
)

graph_builder.add_edge("tools", "agent")

graph_builder.add_conditional_edges(
    "answer_validator",
    validation_router,
    {
        "generate_json": "generate_json",
        "clarification": "clarification",
    },
)

graph_builder.add_edge("clarification", "generate_json")
graph_builder.add_edge("rephrase", "generate_json")
graph_builder.add_edge("generate_json", END)

# Compile with memory checkpointer for cross-turn entity persistence
memory = MemorySaver()
agent_app = graph_builder.compile(checkpointer=memory)


# ═══════════════════════════════════════════════════════════════════════
#  PUBLIC API
# ═══════════════════════════════════════════════════════════════════════

FORECAST_TOOLS = {"get_next_race_forecast", "get_season_forecast"}
MAX_THREADS = 500  # conversations kept in memory
MAX_SAVED = 500  # forecast answers kept in memory
_threads: "OrderedDict[str, None]" = OrderedDict()
_saved: "OrderedDict[tuple, Dict[str, Any]]" = OrderedDict()


def _remember_thread(thread_id: str) -> bool:
    """Track a conversation, dropping the oldest ones. True if it is new."""
    is_new = thread_id not in _threads
    _threads[thread_id] = None
    _threads.move_to_end(thread_id)
    while len(_threads) > MAX_THREADS:
        memory.delete_thread(_threads.popitem(last=False)[0])
    return is_new


def _forecast_without_llm(message: str) -> Optional[str]:
    """The saved forecast as it stands, for when the language model is unavailable."""
    if detect_intent(message) != "forecast" or "what if" in message.lower():
        return None  # a what-if has to be understood first
    if re.search(r"\bnext (?:race|grand prix|gp)\b", message.lower()):
        text = forecast.next_race_text()
    else:
        year = re.search(r"\b20\d\d\b", message)
        drivers = {d["resolved"] for d in extract_entities_local(message)["drivers"]}
        text = forecast.season_text(int(year.group()) if year else None, sorted(drivers))
    return "The writing assistant is unavailable right now, so here is the saved forecast as it stands.\n\n" + text


def chat_with_agent(message: str, thread_id: str) -> Dict[str, Any]:
    if not (api_key or gemini_key):
        return {
            "text_response": "No language model key is configured (TOKEN_ROUTER_KEY or GOOGLE_API_KEY).",
            "metadata": {
                "timestamp": datetime.datetime.utcnow().isoformat() + "Z",
                "session": "Error",
                "entities": [],
            },
            "visualizations": [],
            "tables": [],
        }

    config = {"configurable": {"thread_id": thread_id}}
    is_new = _remember_thread(thread_id)

    try:
        # An opening question means the same whoever asks it, so its forecast answer is
        # shared until the outlook changes. Follow-ups depend on what was said before.
        saved_as = (forecast.label(forecast.load()), " ".join(message.lower().split()).rstrip("?!. "))
        if is_new and saved_as in _saved:
            answer = _saved[saved_as]
            agent_app.update_state(
                config,
                {"messages": [HumanMessage(content=message), AIMessage(content=answer["text_response"], name="saved_answer")]},
                as_node="generate_json",
            )
            return answer

        events = agent_app.stream(
            {"messages": [("user", message)]},
            config,
            stream_mode="values",
        )

        final_state = None
        for event in events:
            final_state = event

        last_msg = final_state["messages"][-1]
        try:
            data = json.loads(last_msg.content)
            data["text_response"] = re.sub(r"\s*\((?:DRV|TRK)_\w+\)", "", data["text_response"])
            sources = [str(m.content) for m in _this_turn(final_state["messages"])
                       if m.type == "tool" and m.name in FORECAST_TOOLS]
            if sources:
                source = "\n\n".join(sources)
                # A follow-up may compare with a forecast given earlier in the conversation.
                known = "\n".join(str(m.content) for m in final_state["messages"]
                                  if m.name in FORECAST_TOOLS or m.name == "saved_answer")
                invented = forecast.unsupported_percentages(data["text_response"], known)
                if invented:
                    logger.warning("Answer had percentages the forecast did not: %s", invented)
                    data["text_response"] = source
            if "metadata" not in data or not data["metadata"]:
                data["metadata"] = {
                    "timestamp": datetime.datetime.utcnow().isoformat() + "Z",
                    "session": "ParcFermé AI",
                    "entities": [],
                }
            if sources and is_new:
                _saved[saved_as] = data
                while len(_saved) > MAX_SAVED:
                    _saved.popitem(last=False)
            return data
        except Exception:
            return {
                "text_response": last_msg.content,
                "metadata": {
                    "timestamp": datetime.datetime.utcnow().isoformat() + "Z",
                    "session": "Fallback Agent",
                    "entities": [],
                },
                "visualizations": [],
                "tables": [],
            }

    except Exception as e:
        logger.exception("Chat agent failed")
        forecast_only = _forecast_without_llm(message)
        if forecast_only:
            return {
                "text_response": forecast_only,
                "metadata": {
                    "timestamp": datetime.datetime.utcnow().isoformat() + "Z",
                    "session": "Saved forecast",
                    "entities": [],
                },
                "visualizations": [],
                "tables": [],
            }
        error_str = str(e)
        if "429" in error_str or "rate limit" in error_str.lower():
            return {
                "text_response": (
                    "⚠️ **Telemetry Overload!** ParcFermé AI is currently processing "
                    "too many complex requests (Groq TPM rate limit reached). "
                    "Please wait 60 seconds and try again."
                ),
                "metadata": {
                    "timestamp": datetime.datetime.utcnow().isoformat() + "Z",
                    "session": "System Defense",
                    "entities": [],
                },
                "visualizations": [],
                "tables": [],
            }
        return {
            "text_response": "The assistant hit a problem and could not answer. Try again in a minute.",
            "metadata": {
                "timestamp": datetime.datetime.utcnow().isoformat() + "Z",
                "session": "System Defense",
                "entities": [],
            },
            "visualizations": [],
            "tables": [],
        }
