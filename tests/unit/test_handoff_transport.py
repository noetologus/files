"""The u3ve.handoff/2.2 transport: seal, validate, receive, sweep, migrate.

Each refusal is a typed H-xx result, so the test names the code rather than
matching a message.  Time comes from a fixed clock and storage is the
in-memory channel, which is the same adapter the browser uses.
"""
from __future__ import annotations

import json

import pytest

from s2m_atlas.core import handoff as H

BANK = {"schema": "u3ve.bank/1.2", "symbols": {"x": {}}, "equations": []}
ORIGIN = {"page": "synthesis", "action": "send-bank", "ts": 1000, "appVersion": "28.3.0"}


def _sealed(kind="bank", payload=None, **kwargs):
    return H.seal(kind, BANK if payload is None else payload, origin=ORIGIN, **kwargs)


def test_seal_binds_payload_and_origin():
    env = _sealed()
    assert env["schema"] == H.SCHEMA
    assert env["expiresAt"] == 1000 + H.TTL_SECONDS
    assert env["envelopeId"] == H.envelope_id(env["payload"], env["origin"])
    assert env["checksum"] == H.checksum(env["payload"])
    assert H.quota_bytes(env) <= H.MAX_BYTES
    assert H.validate(env, now=1001)["ok"] is True


def test_seal_uses_the_injected_clock():
    env = H.seal("bank", BANK, origin={"page": "atlas", "action": "journal"},
                 clock=H.FixedClock(500), ttl=60)
    assert env["expiresAt"] == 560 and env["origin"]["ts"] == 500


def test_seal_refuses_an_unknown_kind_page_action_and_tier():
    with pytest.raises(Exception) as exc:
        H.seal("mystery", {}, origin=ORIGIN)
    assert exc.value.code == "H-06"
    with pytest.raises(Exception) as exc:
        H.seal("bank", BANK, origin={**ORIGIN, "page": "nowhere"})
    assert exc.value.code == "H-07"
    with pytest.raises(Exception) as exc:
        H.seal("bank", BANK, origin={**ORIGIN, "action": "hack"})
    assert exc.value.code == "H-07"
    with pytest.raises(Exception) as exc:
        H.seal("bank", BANK, origin=ORIGIN, tier="Z")
    assert exc.value.code == "H-14"


def test_seal_refuses_a_payload_over_the_quota():
    big = {"schema": "u3ve.bank/1.2", "symbols": {"x" * 200: {}},
           "equations": [{"text": "y" * 400} for _ in range(100)]}
    with pytest.raises(Exception) as exc:
        H.seal("bank", big, origin=ORIGIN)
    assert exc.value.code == "H-11"


@pytest.mark.parametrize("kind,payload,field", [
    ("bank", {"schema": "u3ve.other/1.0"}, "schema"),
    ("bank", {"schema": "u3ve.bank/1.2", "symbols": []}, "symbols"),
    ("bank", {"schema": "u3ve.bank/1.2", "symbols": {}, "equations": {}}, "equations"),
    ("model-spec", {}, "id"),
    ("solver-task", {"text": "   "}, "text"),
    ("mir", {}, "payload"),
    ("evidence", {}, "payload"),
    ("report", {"journal": {}}, "journal"),
])
def test_payload_validation_names_the_bad_field(kind, payload, field):
    with pytest.raises(Exception) as exc:
        H.validate_payload(kind, payload)
    assert exc.value.code == "H-05" and field in str(exc.value.message)


def test_a_model_spec_needs_an_id_or_formula_text():
    H.validate_payload("model-spec", {"formulaText": "x = 2"})
    H.validate_payload("model-spec", {"id": "m1"})


def test_validate_reports_every_refusal_code():
    good = _sealed()
    assert H.validate("not-a-dict")["code"] == "H-08"
    assert H.validate({**good, "schema": "u3ve.handoff/1.0"})["code"] == "H-02"
    assert H.validate({**good, "kind": "unknown"})["code"] == "H-06"
    assert H.validate({**good, "tier": None})["code"] == "H-14"
    missing = dict(good)
    missing.pop("checksum")
    assert H.validate(missing)["code"] == "H-05"
    assert H.validate({**good, "origin": {"page": "synthesis"}})["code"] == "H-05"
    assert H.validate({**good, "origin": {**good["origin"], "page": "nowhere"}})["code"] == "H-07"
    assert H.validate({**good, "origin": {**good["origin"], "action": "hack"}})["code"] == "H-07"
    assert H.validate({**good, "payload": {"schema": "nope"}})["code"] == "H-05"
    assert H.validate({**good, "checksum": "fnv1a-64:0000000000000000"})["code"] == "H-03"
    assert H.validate({**good, "envelopeId": "he-000000000000"})["code"] == "H-13"
    assert H.validate(good, now=good["expiresAt"])["code"] == "H-04"
    assert H.validate(good, now=1, seen={good["envelopeId"]})["code"] == "H-09"


def test_read_accepts_text_and_bytes_and_reports_garbage():
    env = _sealed()
    assert H.read(json.dumps(env))["ok"] is True
    assert H.read(json.dumps(env).encode("utf-8"))["ok"] is True
    assert H.read(None)["code"] == "H-01"
    assert H.read("")["code"] == "H-01"
    assert H.read("{not json")["code"] == "H-08"
    assert H.read(b"\xff\xfe\x00")["code"] == "H-08"


def test_normalize_projects_the_payload_the_target_needs():
    task = _sealed("solver-task", {"text": "minimize x", "meta": {"tier": "B"}})
    assert H.validate(task)["normalized"] == {"text": "minimize x", "meta": {"tier": "B"}}
    assert H.validate(_sealed())["normalized"] == BANK


def test_receive_keeps_a_bad_envelope_and_consumes_a_good_one():
    channel = H.MemoryChannel({"slot": json.dumps(_sealed())})
    result = H.receive(channel, "slot", now=1001)
    assert result["ok"] is True and channel.get("slot") is None
    assert channel.journal[-1]["action"] == "consume"
    assert H.receive(channel, "slot", now=1001)["code"] == "H-01"
    assert channel.journal[-1]["action"] == "keep"
    channel.set("bad", "{oops")
    assert H.receive(channel, "bad", now=1001)["code"] == "H-08"
    assert channel.get("bad") == "{oops"


def test_receive_honours_the_seen_set():
    env = _sealed()
    channel = H.MemoryChannel({"slot": json.dumps(env)})
    assert H.receive(channel, "slot", now=1001,
                     seen={env["envelopeId"]})["code"] == "H-09"


def test_sweep_removes_broken_keys_and_keeps_valid_ones():
    good = _sealed()
    stale = _sealed(ttl=-10)
    channel = H.MemoryChannel({"good": json.dumps(good), "stale": json.dumps(stale),
                               "junk": "not json", "tampered": json.dumps(
                                   {**good, "checksum": "fnv1a-64:0000000000000000"})})
    result = H.sweep(channel, ["good", "stale", "junk", "tampered", "absent"], now=1001)
    assert result["kept"] == ["good"]
    assert set(result["removed"]) == {"stale", "junk", "tampered"}
    assert result["errors"] == []


def test_sweep_reports_structural_errors_separately():
    channel = H.MemoryChannel({"bad": json.dumps({"schema": "u3ve.handoff/1.0"})})
    result = H.sweep(channel, ["bad"], now=1001)
    assert result["removed"] == ["bad"] and result["errors"][0]["code"] == "H-02"


def test_migrate_legacy_imports_valid_payloads_and_removes_every_key():
    channel = H.MemoryChannel({
        "u3ve.mathgen.pending": json.dumps(BANK),
        "u3ve.synth.pending": json.dumps({"id": "m1"}),
        "u3ve.solver.pending": json.dumps({"text": "maximize y"}),
    })
    out = H.migrate_legacy(channel, now=1000)
    assert out["bank"] == BANK and out["modelSpec"] == {"id": "m1"}
    assert out["solver"] == {"text": "maximize y"}
    assert out["errors"] == [] and len(out["removed"]) == 3
    assert channel.values == {}


def test_migrate_legacy_reports_bad_payloads_and_still_removes_them():
    channel = H.MemoryChannel({
        "u3ve.mathgen.pending": json.dumps({"schema": "bad"}),
        "u3ve.synth.pending": json.dumps({"no": "id"}),
        "u3ve.solver.pending": json.dumps({"text": ""}),
    })
    out = H.migrate_legacy(channel, now=1000)
    assert out["bank"] is None and out["modelSpec"] is None and out["solver"] is None
    assert len(out["errors"]) == 3 and len(out["removed"]) == 3
    assert channel.values == {}


def test_message_renders_the_documented_codes():
    assert H.message("H-01") == "channel is empty"
    assert "u3ve.bank/9" in H.message("H-02", schema="u3ve.bank/9")
    assert H.message("H-99") == "H-99"
    assert H.fail("H-04")["ok"] is False


def test_bank_carries_the_entity_class_and_reason():
    """2.2: the receiving page can show why a name is an object."""
    bank = {"schema": "u3ve.bank/1.2", "symbols": {"x": {}}, "equations": [],
            "entities": [{"name": "котел", "class": "object", "reason": "default_object"},
                         {"name": "влажность", "class": "attribute", "reason": "property_prefix"}]}
    env = _sealed(payload=bank)
    assert H.validate(env, now=1001)["ok"] is True
    assert env["payload"]["entities"][1]["reason"] == "property_prefix"


def test_bank_with_an_unknown_entity_class_is_refused():
    for row, field in (({"name": "котел", "class": "planet"}, "entities.class"),
                       ({"class": "object"}, "entities.name"),
                       ("котел", "entities.name")):
        bank = {"schema": "u3ve.bank/1.2", "symbols": {"x": {}}, "equations": [],
                "entities": [row]}
        with pytest.raises(Exception) as exc:
            H.seal("bank", bank, origin=ORIGIN)
        assert exc.value.code == "H-05" and field in str(exc.value.message)


def test_entity_list_is_optional_and_an_absent_field_is_not_a_refusal():
    env = _sealed()
    assert "entities" not in env["payload"]
    assert H.validate(env, now=1001)["ok"] is True
