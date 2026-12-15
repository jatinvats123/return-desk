import struct
import unittest

from solders.compute_budget import set_compute_unit_limit
from solders.instruction import Instruction
from solders.pubkey import Pubkey
from solders.system_program import ID as SYSTEM
from solders.transaction import Transaction
from solders.transaction_metadata import FailedTransactionMetadata

from support import Fixture, NOW, PRINCIPAL, PROGRAM, TOKEN, meta, pda, text


class Returns(unittest.TestCase):
    def setUp(self):
        self.f = Fixture()
        self.receipt, result = self.f.offer()
        self.f.ok(result)
        self.f.ok(self.f.send(self.f.borrower, self.f.fund_ix(self.receipt)))
        self.vault = pda(b"vault", bytes(self.receipt))

    def failed(self, result, code=None):
        self.assertIsInstance(result, FailedTransactionMetadata, str(result))
        if code is not None:
            self.assertIn(f"Custom({code})", str(result.err()))

    def outstanding(self, before):
        self.assertEqual(self.f.data(self.receipt), before)
        self.assertEqual(self.f.data(self.f.asset)[56:88], bytes(self.receipt))
        self.assertEqual(self.f.amount(self.vault), PRINCIPAL)

    def test_worker_refunds_exact_original_borrower_without_borrower_signer(self):
        f = self.f
        f.time(NOW + 30)
        ix = f.return_ix(self.receipt)
        self.assertEqual([a.pubkey for a in ix.accounts if a.is_signer], [f.worker.pubkey()])
        self.assertNotIn(f.borrower.pubkey(), [a.pubkey for a in ix.accounts])
        f.ok(f.send(f.worker, ix))
        self.assertEqual(f.amount(f.source), PRINCIPAL * 2)
        self.assertEqual(f.amount(self.vault), 0)
        data = f.data(self.receipt)
        self.assertEqual(data[8], 3)
        self.assertEqual(struct.unpack_from("<q", data, 236)[0], NOW + 30)
        self.assertEqual(f.data(f.asset)[56:88], bytes(Pubkey.default()))

    def test_identical_and_raced_returns_have_no_second_credit(self):
        f = self.f
        ix = f.return_ix(self.receipt)
        txs = [Transaction.new_signed_with_payer([set_compute_unit_limit(limit), ix],
               f.worker.pubkey(), [f.worker], f.svm.latest_blockhash()) for limit in [200_000, 200_001]]
        for tx in txs:
            simulation = f.svm.simulate_transaction(tx)
            self.assertNotIsInstance(simulation, FailedTransactionMetadata, str(simulation))
        f.ok(f.svm.send_transaction(txs[0]))
        returned = f.data(self.receipt)
        self.failed(f.svm.send_transaction(txs[0]))
        self.failed(f.svm.send_transaction(txs[1]), 6003)
        self.assertEqual(f.data(self.receipt), returned)
        self.assertEqual(f.amount(f.source), PRINCIPAL * 2)
        self.assertEqual(f.amount(self.vault), 0)

    def test_unauthorized_worker_and_missing_worker_signature(self):
        f = self.f
        before = f.data(self.receipt)
        self.failed(f.send(f.stranger, f.return_ix(self.receipt, worker=f.stranger.pubkey())), 6000)
        ix = f.return_ix(self.receipt)
        accounts = list(ix.accounts)
        accounts[0] = meta(f.worker.pubkey())
        result = f.send(f.stranger, Instruction(PROGRAM, ix.data, accounts))
        self.failed(result)
        self.assertIn("MissingRequiredSignature", str(result.err()))
        self.outstanding(before)

    def test_wrong_destination_mint_vault_desk_and_active_issue(self):
        f = self.f
        before = f.data(self.receipt)
        attacker_ata = f.make_ata(f.stranger.pubkey(), f.mints[0])
        self.failed(f.send(f.worker, f.return_ix(self.receipt, destination=attacker_ata)), 6009)
        self.failed(f.send(f.worker, f.return_ix(self.receipt, mint=f.mints[1])), 6007)
        self.failed(f.send(f.worker, f.return_ix(self.receipt, vault=attacker_ata)), 6002)
        other_desk_id = text("desk2", 16)
        other_desk = pda(b"desk", bytes(f.admin.pubkey()), other_desk_id)
        data = bytes([1]) + bytes(f.worker.pubkey()) + other_desk_id + b"".join(bytes(m) for m in f.mints)
        f.ok(f.send(f.admin, Instruction(PROGRAM, data, [meta(f.admin.pubkey(), True, True),
            meta(other_desk, True), meta(f.mints[0]), meta(f.mints[1]), meta(SYSTEM)])))
        self.failed(f.send(f.worker, f.return_ix(self.receipt, config=other_desk)), 6002)
        other_id = text("PB-08", 16)
        other_asset = pda(b"asset", bytes(f.desk), other_id)
        f.ok(f.send(f.admin, Instruction(PROGRAM, bytes([2]) + other_id,
            [meta(f.admin.pubkey(), True, True), meta(f.desk), meta(other_asset, True), meta(SYSTEM)])))
        self.failed(f.send(f.worker, f.return_ix(self.receipt, asset=other_asset)), 6002)
        self.outstanding(before)
        self.assertEqual(f.amount(attacker_ata), 0)

    def test_failure_after_credit_rolls_back_loan_asset_and_tokens(self):
        f = self.f
        before = f.data(self.receipt)
        result = f.send(f.worker, f.return_ix(self.receipt, writable_asset=False))
        self.failed(result, 6002)
        self.assertIn("Program log: Instruction: TransferChecked", result.meta().logs())
        self.outstanding(before)
        self.assertEqual(f.amount(f.source), PRINCIPAL)
        f.ok(f.send(f.worker, f.return_ix(self.receipt)))
        self.assertEqual(f.amount(f.source), PRINCIPAL * 2)

    def test_frozen_credit_account_stays_outstanding_until_repaired(self):
        f = self.f
        before = f.data(self.receipt)
        accounts = [meta(f.source, True), meta(f.mints[0]), meta(f.admin.pubkey(), signer=True)]
        f.ok(f.send(f.admin, Instruction(TOKEN, bytes([10]), accounts)))
        self.failed(f.send(f.worker, f.return_ix(self.receipt)), 6009)
        self.outstanding(before)
        f.ok(f.send(f.admin, Instruction(TOKEN, bytes([11]), accounts)))
        f.ok(f.send(f.worker, f.return_ix(self.receipt)))
        self.assertEqual(f.amount(f.source), PRINCIPAL * 2)

    def test_missing_original_account_pending_then_canonical_recreation(self):
        f = self.f
        other = f.make_ata(f.stranger.pubkey(), f.mints[0])
        f.ok(f.send(f.borrower, Instruction(TOKEN, bytes([3]) + struct.pack("<Q", PRINCIPAL),
            [meta(f.source, True), meta(other, True), meta(f.borrower.pubkey(), signer=True)])))
        f.ok(f.send(f.borrower, Instruction(TOKEN, bytes([9]), [meta(f.source, True),
            meta(f.borrower.pubkey(), True), meta(f.borrower.pubkey(), signer=True)])))
        closed = f.svm.get_account(f.source)
        self.assertEqual(closed.lamports, 0)
        self.assertEqual(bytes(closed.data), b"")
        self.assertEqual(closed.owner, SYSTEM)
        before = f.data(self.receipt)
        self.failed(f.send(f.worker, f.return_ix(self.receipt)), 6002)
        self.outstanding(before)
        recreated = f.make_ata(f.borrower.pubkey(), f.mints[0], payer=f.worker)
        self.assertEqual(recreated, f.source)
        f.ok(f.send(f.worker, f.return_ix(self.receipt)))
        self.assertEqual(f.amount(f.source), PRINCIPAL)
        self.assertEqual(f.amount(other), PRINCIPAL)

    def test_old_receipt_cannot_refund_a_new_rental(self):
        f = self.f
        f.ok(f.send(f.worker, f.return_ix(self.receipt)))
        original_returned = f.data(self.receipt)
        other_source = f.make_ata(f.stranger.pubkey(), f.mints[0])
        f.mint_to(f.mints[0], other_source, PRINCIPAL)
        second, result = f.offer(number=2, borrower=f.stranger.pubkey()); f.ok(result)
        f.ok(f.send(f.stranger, f.fund_ix(second, borrower=f.stranger.pubkey(), source=other_source)))
        self.failed(f.send(f.worker, f.return_ix(self.receipt)), 6003)
        self.assertEqual(f.data(self.receipt), original_returned)
        self.assertEqual(f.data(second)[8], 2)
        self.assertEqual(f.data(f.asset)[56:88], bytes(second))
        self.assertEqual(f.amount(f.source), PRINCIPAL * 2)
        self.assertEqual(f.amount(other_source), 0)
        self.assertEqual(f.amount(pda(b"vault", bytes(second))), PRINCIPAL)
        f.ok(f.send(f.worker, f.return_ix(second, destination=other_source)))
        self.assertEqual(f.amount(other_source), PRINCIPAL)

    def test_overdue_refund_without_any_price_service(self):
        f = self.f
        due = struct.unpack_from("<q", f.data(self.receipt), 228)[0]
        f.time(due + 30 * 24 * 3600)
        self.assertEqual(f.data(self.receipt)[8], 2)
        self.assertEqual(f.amount(self.vault), PRINCIPAL)
        f.ok(f.send(f.worker, f.return_ix(self.receipt)))
        self.assertEqual(f.data(self.receipt)[8], 3)
        self.assertEqual(f.amount(f.source), PRINCIPAL * 2)
        self.assertEqual(f.amount(self.vault), 0)


if __name__ == "__main__":
    unittest.main()
