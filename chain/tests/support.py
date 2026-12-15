"""Real SBF/SPL transaction fixtures; every token is created inside LiteSVM."""
import hashlib
import struct
from pathlib import Path

from solders.clock import Clock
from solders.instruction import AccountMeta as Meta, Instruction
from solders.keypair import Keypair
from solders.litesvm import LiteSVM
from solders.pubkey import Pubkey
from solders.system_program import ID as SYSTEM, create_account, CreateAccountParams
from solders.transaction import Transaction
from solders.transaction_metadata import TransactionMetadata

TOKEN = Pubkey.from_string("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA")
ATA = Pubkey.from_string("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL")
PROGRAM = Pubkey.from_bytes(hashlib.sha256(b"Return Desk local program v1").digest())
NOW = 1_800_000_000
PRINCIPAL = 5_000_000_000


def text(value, size):
    encoded = value.encode("ascii")
    if not 0 < len(encoded) <= size:
        raise ValueError("invalid fixed string length")
    return encoded.ljust(size, b"\0")


def pda(*seeds):
    return Pubkey.find_program_address(list(seeds), PROGRAM)[0]


def ata(owner, mint):
    return Pubkey.find_program_address([bytes(owner), bytes(TOKEN), bytes(mint)], ATA)[0]


def meta(key, writable=False, signer=False):
    return Meta(key, signer, writable)


class Fixture:
    def __init__(self):
        self.svm = LiteSVM().with_spl_programs()
        self.svm.add_program_from_file(PROGRAM, Path(__file__).resolve().parents[1] / "target/deploy/return_desk.so")
        self.admin, self.worker, self.borrower, self.stranger = [
            Keypair.from_seed(bytes([i]) * 32) for i in range(1, 5)
        ]
        for wallet in [self.admin, self.worker, self.borrower, self.stranger]:
            self.svm.airdrop(wallet.pubkey(), 10_000_000_000)
        self.time(NOW)
        self.mints = [self.make_mint(i) for i in [5, 6]]
        self.source = self.make_ata(self.borrower.pubkey(), self.mints[0])
        self.mint_to(self.mints[0], self.source, PRINCIPAL * 2)
        self.desk_id = text("desk1", 16)
        self.asset_id = text("PB-07", 16)
        self.desk = pda(b"desk", bytes(self.admin.pubkey()), self.desk_id)
        self.asset = pda(b"asset", bytes(self.desk), self.asset_id)
        data = bytes([1]) + bytes(self.worker.pubkey()) + self.desk_id + b"".join(bytes(m) for m in self.mints)
        self.ok(self.send(self.admin, Instruction(PROGRAM, data, [meta(self.admin.pubkey(), True, True),
            meta(self.desk, True), meta(self.mints[0]), meta(self.mints[1]), meta(SYSTEM)])))
        self.ok(self.send(self.admin, Instruction(PROGRAM, bytes([2]) + self.asset_id,
            [meta(self.admin.pubkey(), True, True), meta(self.desk), meta(self.asset, True), meta(SYSTEM)])))

    def time(self, timestamp):
        clock = self.svm.get_clock()
        self.svm.set_clock(Clock(clock.slot, clock.epoch_start_timestamp, clock.epoch,
                                 clock.leader_schedule_epoch, timestamp))

    def send(self, payer, instruction, extra=()):
        # Avoid a previous successful transaction's duplicate-signature cache.
        self.svm.expire_blockhash()
        tx = Transaction.new_signed_with_payer([instruction], payer.pubkey(),
            [payer, *extra], self.svm.latest_blockhash())
        return self.svm.send_transaction(tx)

    @staticmethod
    def ok(result):
        if not isinstance(result, TransactionMetadata):
            raise AssertionError(str(result))
        return result

    def make_mint(self, seed):
        wallet = Keypair.from_seed(bytes([seed]) * 32)
        self.ok(self.send(self.admin, create_account(CreateAccountParams(
            from_pubkey=self.admin.pubkey(), to_pubkey=wallet.pubkey(),
            lamports=self.svm.minimum_balance_for_rent_exemption(82), space=82, owner=TOKEN)), [wallet]))
        data = bytes([20, 6]) + bytes(self.admin.pubkey()) + bytes([1]) + bytes(self.admin.pubkey())
        self.ok(self.send(self.admin, Instruction(TOKEN, data, [meta(wallet.pubkey(), True)])))
        return wallet.pubkey()

    def make_ata(self, owner, mint, payer=None):
        payer = payer or self.admin
        address = ata(owner, mint)
        self.ok(self.send(payer, Instruction(ATA, bytes([1]), [meta(payer.pubkey(), True, True),
            meta(address, True), meta(owner), meta(mint), meta(SYSTEM), meta(TOKEN)])))
        return address

    def mint_to(self, mint, destination, amount):
        self.ok(self.send(self.admin, Instruction(TOKEN, bytes([7]) + struct.pack("<Q", amount),
            [meta(mint, True), meta(destination, True), meta(self.admin.pubkey(), signer=True)])))

    def offer(self, number=1, principal=PRINCIPAL, expires=NOW + 60, borrower=None,
              mint=None, previous=SYSTEM, worker=None, term=4, policy="pilot-v1"):
        worker = worker or self.worker
        borrower = borrower or self.borrower.pubkey()
        mint = mint or self.mints[0]
        loan_id = number.to_bytes(32, "little")
        receipt = pda(b"loan", bytes(self.asset), loan_id)
        data = bytes([3]) + loan_id + bytes(borrower) + struct.pack("<QHq", principal, term, expires) + text(policy, 32)
        result = self.send(worker, Instruction(PROGRAM, data, [meta(worker.pubkey(), True, True),
            meta(self.desk), meta(self.asset, True), meta(receipt, True), meta(mint), meta(previous), meta(SYSTEM)]))
        return receipt, result

    def fund_ix(self, receipt, borrower=None, mint=None, source=None, vault=None,
                writable_loan=True, config=None, token_program=TOKEN):
        borrower = borrower or self.borrower.pubkey()
        mint = mint or self.mints[0]
        vault = vault or pda(b"vault", bytes(receipt))
        return Instruction(PROGRAM, bytes([4]), [meta(borrower, True, True), meta(config or self.desk),
            meta(self.asset), meta(receipt, writable_loan), meta(mint), meta(source or self.source, True),
            meta(vault, True), meta(token_program), meta(SYSTEM)])

    def amount(self, address):
        account = self.svm.get_account(address)
        return None if account is None else struct.unpack_from("<Q", account.data, 64)[0]

    def return_ix(self, receipt, worker=None, config=None, asset=None, mint=None,
                  destination=None, vault=None, writable_asset=True):
        return Instruction(PROGRAM, bytes([5]), [meta(worker or self.worker.pubkey(), signer=True),
            meta(config or self.desk), meta(asset or self.asset, writable_asset), meta(receipt, True),
            meta(mint or self.mints[0]), meta(destination or self.source, True),
            meta(vault or pda(b"vault", bytes(receipt)), True), meta(TOKEN)])

    def data(self, address):
        account = self.svm.get_account(address)
        return None if account is None else bytes(account.data)
