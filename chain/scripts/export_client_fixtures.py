"""Public read-only replay fixtures captured from the compiled program, no keys."""
import base64
import hashlib
import json
import sys
from pathlib import Path

from solders.hash import Hash

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tests"))
from support import Fixture, PROGRAM, pda  # noqa: E402

f = Fixture()
receipt, result = f.offer()
f.ok(result)
vault = pda(b"vault", bytes(receipt))
addresses = [PROGRAM, f.desk, f.asset, receipt, vault, f.source, *f.mints]


def snapshot():
    values = {}
    for address in addresses:
        account = f.svm.get_account(address)
        if account is not None:
            values[str(address)] = {"owner": str(account.owner), "lamports": account.lamports,
                "executable": account.executable, "rentEpoch": account.rent_epoch,
                "data": base64.b64encode(b"" if address == PROGRAM else bytes(account.data)).decode()}
    return values


offered = snapshot()
f.ok(f.send(f.borrower, f.fund_ix(receipt)))
active = snapshot()
f.ok(f.send(f.worker, f.return_ix(receipt)))
returned = snapshot()
config = {"cluster": "localnet", "programId": str(PROGRAM), "deskAuthority": str(f.admin.pubkey()),
    "deskAddress": str(f.desk), "deskId": "desk1", "worker": str(f.worker.pubkey()),
    "mints": {"DEMO_SKR": str(f.mints[0]), "DEMO_USDC": str(f.mints[1])},
    "genesisHash": str(Hash.from_bytes(hashlib.sha256(b"Return Desk isolated LiteSVM genesis").digest())),
    "practice": True, "signingEnabled": False}
output = {"mode": "replay", "proof": "Captured actual local SBF; not devnet; program ELF bytes omitted",
    "config": config, "assetId": "PB-07", "loanId": (1).to_bytes(32, "little").hex(),
    "borrower": str(f.borrower.pubkey()), "accounts": {"loan": str(receipt), "vault": str(vault), "borrowerAta": str(f.source)},
    "snapshots": {"OFFERED": offered, "ACTIVE": active, "RETURNED": returned}}
directory = ROOT / "exports/fixtures"
directory.mkdir(exist_ok=True)
(directory / "local-accounts.json").write_text(json.dumps(output, indent=2) + "\n")
print("Generated public signing-disabled local account replay fixtures from SBF")
