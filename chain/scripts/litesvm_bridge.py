"""Test-only stdin transport to the real SBF/SPL runtime; no RPC server or keys."""
import base64
import hashlib
import json
import sys
from pathlib import Path

from solders.clock import Clock
from solders.hash import Hash
from solders.litesvm import LiteSVM
from solders.pubkey import Pubkey
from solders.transaction import Transaction
from solders.transaction_metadata import FailedTransactionMetadata

ROOT = Path(__file__).resolve().parents[1]
PROGRAM = Pubkey.from_bytes(hashlib.sha256(b"Return Desk local program v1").digest())
GENESIS = str(Hash.from_bytes(hashlib.sha256(b"Return Desk isolated LiteSVM genesis").digest()))
svm = LiteSVM().with_spl_programs()
svm.add_program_from_file(PROGRAM, ROOT / "target/deploy/return_desk.so")
clock = svm.get_clock()
svm.set_clock(Clock(clock.slot, clock.epoch_start_timestamp, clock.epoch, clock.leader_schedule_epoch, 1_800_000_000))
statuses = {}


def dispatch(method, params):
    if method == "getGenesisHash":
        return GENESIS
    if method == "getAccountInfo":
        account = svm.get_account(Pubkey.from_string(params[0]))
        return None if account is None else {
            "owner": str(account.owner), "lamports": account.lamports, "executable": account.executable,
            "rentEpoch": account.rent_epoch, "data": base64.b64encode(bytes(account.data)).decode()}
    if method == "getMinimumBalanceForRentExemption":
        return svm.minimum_balance_for_rent_exemption(params[0])
    if method == "getLatestBlockhash":
        svm.expire_blockhash()
        return {"blockhash": str(svm.latest_blockhash()), "lastValidBlockHeight": 1_000_000}
    if method == "getSignatureStatuses":
        return {"value": [statuses.get(signature) for signature in params[0]]}
    if method == "requestAirdrop":
        result = svm.airdrop(Pubkey.from_string(params[0]), params[1])
        if isinstance(result, FailedTransactionMetadata):
            raise ValueError(str(result))
        return str(result.signature())
    if method == "sendTransaction":
        tx = Transaction.from_bytes(base64.b64decode(params[0], validate=True))
        result = svm.send_transaction(tx)
        signature = str(tx.signatures[0])
        failed = isinstance(result, FailedTransactionMetadata)
        statuses[signature] = {"slot": 0, "confirmations": None,
                               "confirmationStatus": "finalized", "err": str(result.err()) if failed else None}
        if failed:
            raise ValueError(f"{result.err()}; logs={result.meta().logs()}")
        return signature
    raise ValueError(f"Unsupported test transport method {method}")


for line in sys.stdin:
    request = {}
    try:
        request = json.loads(line)
        response = {"id": request["id"], "result": dispatch(request["method"], request.get("params", []))}
    except Exception as error:
        response = {"id": request.get("id"), "error": str(error)}
    print(json.dumps(response), flush=True)
