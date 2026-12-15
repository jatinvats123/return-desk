"""Generate native ABI and public samples from source and an executed SBF fixture."""
import hashlib
import json
import re
import struct
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tests"))
from support import Fixture, PROGRAM, TOKEN, ATA, pda  # noqa: E402


def generate():
    source = (ROOT / "src/state.rs").read_text()
    error_body = re.search(r"pub enum Error\s*\{([^}]+)\}", source).group(1)
    errors, error_code = {}, 6000
    for name, explicit in re.findall(r"(\w+)\s*(?:=\s*(\d+))?\s*,", error_body):
        error_code = int(explicit) if explicit else error_code
        errors[str(error_code)] = name
        error_code += 1
    sizes = {k.lower(): int(v) for k, v in re.findall(r"pub const (DESK|ASSET|LOAN)_LEN: usize = (\d+);", source)}
    instructions = [
        {"name": "probe", "opcode": 0, "fields": [], "accounts": []},
        {"name": "initializeDesk", "opcode": 1,
         "fields": [["worker", "pubkey"], ["deskId", "ascii16"], ["mintA", "pubkey"], ["mintB", "pubkey"]],
         "accounts": ["admin:signer:writable", "desk:writable", "mintA", "mintB", "systemProgram"]},
        {"name": "registerAsset", "opcode": 2, "fields": [["assetId", "ascii16"]],
         "accounts": ["admin:signer:writable", "desk", "asset:writable", "systemProgram"]},
        {"name": "createOffer", "opcode": 3,
         "fields": [["loanId", "bytes32"], ["borrower", "pubkey"], ["principalRaw", "u64"],
                    ["termHours", "u16"], ["quoteExpiresAt", "i64"], ["policyVersion", "ascii32"]],
         "accounts": ["worker:signer:writable", "desk", "asset:writable", "loan:writable", "mint", "previousLoanOrSystem", "systemProgram"]},
        {"name": "fundLoan", "opcode": 4, "fields": [],
         "accounts": ["borrower:signer:writable", "desk", "asset", "loan:writable", "mint", "borrowerAta:writable", "vault:writable", "tokenProgram", "systemProgram"]},
        {"name": "returnLoan", "opcode": 5, "fields": [],
         "accounts": ["worker:signer", "desk", "asset:writable", "loan:writable", "mint", "borrowerAta:writable", "vault:writable", "tokenProgram"]},
    ]
    dispatch = (ROOT / "src/lib.rs").read_text()
    for opcode, handler in [(1, "initialize"), (2, "register"), (3, "offer"), (4, "fund"), (5, "settle")]:
        assert f"Some(({opcode}, rest)) => program::{handler}" in dispatch
    raw_fields = [
        ("magic", "bytes8", 8), ("status", "u8", 1), ("bump", "u8", 1),
        ("desk", "pubkey", 32), ("asset", "pubkey", 32), ("loanId", "bytes32", 32),
        ("worker", "pubkey", 32), ("borrower", "pubkey", 32), ("mint", "pubkey", 32),
        ("principalRaw", "u64", 8), ("termHours", "u16", 2), ("quoteExpiresAt", "i64", 8),
        ("fundedAt", "i64", 8), ("dueAt", "i64", 8), ("returnedAt", "i64", 8),
        ("policyVersion", "ascii32", 32), ("termsDigest", "bytes32", 32),
    ]
    fields, offset = [], 0
    for name, kind, size in raw_fields:
        fields.append({"name": name, "type": kind, "offset": offset, "size": size})
        offset += size
    assert offset == sizes["loan"]
    source_hash = hashlib.sha256(b"".join(p.read_bytes() for p in sorted((ROOT / "src").glob("*.rs")))).hexdigest()
    abi = {"version": 1, "framework": "native-solana", "sourceSha256": source_hash,
           "encoding": "opcode u8, packed fields, little-endian integers, fixed ASCII zero padding",
           "accountSizes": sizes, "loanFields": fields, "instructions": instructions,
           "statuses": {"1": "OFFERED", "2": "ACTIVE", "3": "RETURNED"}, "errors": errors,
           "decimals": 6, "tokenProgram": str(TOKEN), "associatedTokenProgram": str(ATA),
           "seeds": {"desk": ["desk", "admin:pubkey32", "deskId:ascii16"],
                     "asset": ["asset", "desk:pubkey32", "assetId:ascii16"],
                     "loan": ["loan", "asset:pubkey32", "loanId:bytes32"], "vault": ["vault", "loan:pubkey32"]}}
    f = Fixture()
    receipt, result = f.offer(); f.ok(result)
    f.ok(f.send(f.borrower, f.fund_ix(receipt)))
    data = f.data(receipt)
    iso = lambda value: datetime.fromtimestamp(value, timezone.utc).isoformat().replace("+00:00", "Z")
    sample = {"practice": True, "signingEnabled": False, "proof": "local LiteSVM; no public deployment",
              "cluster": "localnet", "programId": str(PROGRAM), "deskId": "desk1", "assetId": "PB-07",
              "loanId": data[74:106].hex(), "status": "ACTIVE", "worker": str(f.worker.pubkey()),
              "borrower": str(f.borrower.pubkey()), "mint": str(f.mints[0]), "decimals": 6,
              "principalRaw": str(struct.unpack_from("<Q", data, 202)[0]), "termHours": struct.unpack_from("<H", data, 210)[0],
              "quoteExpiresAt": iso(struct.unpack_from("<q", data, 212)[0]), "fundedAt": iso(struct.unpack_from("<q", data, 220)[0]),
              "dueAt": iso(struct.unpack_from("<q", data, 228)[0]), "returnedAt": None,
              "policyVersion": data[244:276].rstrip(b"\0").decode(), "termsDigest": data[276:308].hex(),
              "accounts": {"admin": str(f.admin.pubkey()), "desk": str(f.desk), "asset": str(f.asset),
                           "loan": str(receipt), "vault": str(pda(b"vault", bytes(receipt))), "borrowerAta": str(f.source),
                           "demoSkrMint": str(f.mints[0]), "demoUsdcMint": str(f.mints[1])}}
    for name, value in [("abi.json", abi), ("sample-local.json", sample), ("errors.json", errors)]:
        (ROOT / "exports" / name).write_text(json.dumps(value, indent=2) + "\n")
    f.ok(f.send(f.worker, f.return_ix(receipt)))
    returned_data = f.data(receipt)
    assert returned_data[8] == 3 and f.amount(pda(b"vault", bytes(receipt))) == 0
    returned = {**sample, "status": "RETURNED", "returnedAt": iso(struct.unpack_from("<q", returned_data, 236)[0]),
                "localBalancesRaw": {"borrower": str(f.amount(f.source)), "vault": "0"}, "activeLoan": None}
    (ROOT / "exports/sample-returned-local.json").write_text(json.dumps(returned, indent=2) + "\n")
    print("Generated native ABI and public local sample from executed SBF")


if __name__ == "__main__":
    generate()
