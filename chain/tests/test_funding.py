import hashlib
import struct
import unittest

from solders.instruction import Instruction
from solders.pubkey import Pubkey
from solders.system_program import ID as SYSTEM
from solders.transaction_metadata import FailedTransactionMetadata

from support import Fixture, NOW, PRINCIPAL, PROGRAM, ata, meta, pda, text


class Funding(unittest.TestCase):
    def setUp(self):
        self.f = Fixture()

    def failed(self, result, code=None):
        self.assertIsInstance(result, FailedTransactionMetadata, str(result))
        if code is not None:
            self.assertIn(f"Custom({code})", str(result.err()))

    def assert_unfunded(self, receipt, before, source_amount=PRINCIPAL * 2):
        self.assertEqual(self.f.data(receipt), before)
        self.assertEqual(self.f.amount(self.f.source), source_amount)
        self.assertIsNone(self.f.svm.get_account(pda(b"vault", bytes(receipt))))

    def test_exact_deposit_and_bound_terms(self):
        f = self.f
        receipt, result = f.offer()
        f.ok(result)
        offer = f.data(receipt)
        self.assertEqual(len(offer), 308)
        expected_digest = hashlib.sha256(b"".join([b"rd:terms:v1", bytes(f.desk), bytes(f.asset),
            (1).to_bytes(32, "little"), bytes(f.worker.pubkey()), bytes(f.borrower.pubkey()),
            bytes(f.mints[0]), struct.pack("<QHq", PRINCIPAL, 4, NOW + 60), text("pilot-v1", 32)])).digest()
        self.assertEqual(offer[276:308], expected_digest)
        f.ok(f.send(f.borrower, f.fund_ix(receipt)))
        self.assertEqual(f.amount(f.source), PRINCIPAL)
        vault = pda(b"vault", bytes(receipt))
        self.assertEqual(f.amount(vault), PRINCIPAL)
        vault_data = f.data(vault)
        self.assertEqual(vault_data[:32], bytes(f.mints[0]))
        self.assertEqual(vault_data[32:64], bytes(receipt))
        data = f.data(receipt)
        self.assertEqual(data[8], 2)
        self.assertEqual(data[138:170], bytes(f.borrower.pubkey()))
        self.assertEqual(struct.unpack_from("<Q", data, 202)[0], PRINCIPAL)
        self.assertEqual(struct.unpack_from("<qqq", data, 220), (NOW, NOW + 4 * 3600, 0))
        self.assertEqual(data[276:308], expected_digest)

    def test_worker_role_and_registered_asset_are_required(self):
        receipt, result = self.f.offer(worker=self.f.stranger)
        self.failed(result, 6000)
        self.assertIsNone(self.f.data(receipt))
        f = self.f
        ix = Instruction(PROGRAM, bytes([2]) + text("PB-08", 16), [meta(f.stranger.pubkey(), True, True),
            meta(f.desk), meta(pda(b"asset", bytes(f.desk), text("PB-08", 16)), True), meta(SYSTEM)])
        self.failed(f.send(f.stranger, ix), 6000)

    def test_fund_rejects_wrong_mint_and_rolls_back(self):
        f = self.f
        receipt, result = f.offer(); f.ok(result)
        before = f.data(receipt)
        self.failed(f.send(f.borrower, f.fund_ix(receipt, mint=f.mints[1])), 6007)
        self.assert_unfunded(receipt, before)

    def test_offer_rejects_unallowlisted_mint(self):
        extra = self.f.make_mint(7)
        receipt, result = self.f.offer(mint=extra)
        self.failed(result, 6007)
        self.assertIsNone(self.f.data(receipt))

    def test_expired_offer_at_exact_boundary(self):
        f = self.f
        receipt, result = f.offer(); f.ok(result)
        before = f.data(receipt)
        f.time(NOW + 60)
        self.failed(f.send(f.borrower, f.fund_ix(receipt)), 6004)
        self.assert_unfunded(receipt, before)

    def test_borrower_identity_and_token_owner_checks(self):
        f = self.f
        receipt, result = f.offer(); f.ok(result)
        before = f.data(receipt)
        self.failed(f.send(f.stranger, f.fund_ix(receipt, borrower=f.stranger.pubkey())), 6008)
        other_source = f.make_ata(f.stranger.pubkey(), f.mints[0])
        self.failed(f.send(f.borrower, f.fund_ix(receipt, source=other_source)), 6009)
        self.assert_unfunded(receipt, before)

    def test_missing_borrower_signature_and_wrong_account_owner(self):
        f = self.f
        receipt, result = f.offer(); f.ok(result)
        before = f.data(receipt)
        original = f.fund_ix(receipt)
        accounts = list(original.accounts)
        accounts[0] = meta(f.borrower.pubkey(), True, False)
        result = f.send(f.stranger, Instruction(PROGRAM, original.data, accounts))
        self.failed(result)
        self.assertIn("MissingRequiredSignature", str(result.err()))
        self.failed(f.send(f.borrower, f.fund_ix(receipt, config=f.source)), 6002)
        self.assert_unfunded(receipt, before)

    def test_insufficient_tokens_roll_back_vault_creation(self):
        f = self.f
        receipt, result = f.offer(principal=PRINCIPAL * 3); f.ok(result)
        before = f.data(receipt)
        self.failed(f.send(f.borrower, f.fund_ix(receipt)))
        self.assert_unfunded(receipt, before)

    def test_failure_after_transfer_rolls_back_every_account(self):
        f = self.f
        receipt, result = f.offer(); f.ok(result)
        before = f.data(receipt)
        asset_before = f.data(f.asset)
        lamports_before = f.svm.get_balance(f.borrower.pubkey())
        result = f.send(f.borrower, f.fund_ix(receipt, writable_loan=False))
        self.failed(result, 6002)
        self.assertIn("Program log: Instruction: TransferChecked", result.meta().logs())
        self.assert_unfunded(receipt, before)
        self.assertEqual(f.data(f.asset), asset_before)
        self.assertEqual(f.svm.get_balance(f.borrower.pubkey()), lamports_before - 5000)

    def test_double_fund_and_raced_offer(self):
        f = self.f
        receipt, result = f.offer(); f.ok(result)
        competing, result = f.offer(number=2, previous=receipt)
        self.failed(result, 6006)
        self.assertIsNone(f.data(competing))
        f.ok(f.send(f.borrower, f.fund_ix(receipt)))
        funded = f.data(receipt)
        self.failed(f.send(f.borrower, f.fund_ix(receipt)), 6003)
        self.assertEqual(f.data(receipt), funded)
        self.assertEqual(f.amount(f.source), PRINCIPAL)
        self.assertEqual(f.amount(pda(b"vault", bytes(receipt))), PRINCIPAL)
        _, result = f.offer(number=3, previous=receipt)
        self.failed(result, 6006)

    def test_expired_offer_replacement_and_never_reused_id(self):
        f = self.f
        first, result = f.offer(); f.ok(result)
        first_data = f.data(first)
        f.time(NOW + 60)
        second, result = f.offer(number=2, previous=first, expires=NOW + 120); f.ok(result)
        self.failed(f.send(f.borrower, f.fund_ix(first)), 6003)
        self.assertEqual(f.data(first), first_data)
        f.time(NOW + 120)
        _, result = f.offer(number=1, previous=second, expires=NOW + 180)
        self.failed(result, 6003)
        self.assertEqual(f.data(first), first_data)
        self.assertEqual(f.data(f.asset)[56:88], bytes(second))
        third, result = f.offer(number=3, previous=second, expires=NOW + 180); f.ok(result)
        self.assertNotEqual(third, first)
        self.assertNotEqual(pda(b"vault", bytes(first)), pda(b"vault", bytes(third)))

    def test_invalid_terms_and_counterfeit_vault(self):
        f = self.f
        for kwargs in [{"principal": 0}, {"term": 12}, {"expires": NOW}]:
            with self.subTest(kwargs=kwargs):
                receipt, result = f.offer(**kwargs)
                self.failed(result)
                self.assertIsNone(f.data(receipt))
        receipt, result = f.offer(); f.ok(result)
        before = f.data(receipt)
        self.failed(f.send(f.borrower, f.fund_ix(receipt, vault=Pubkey.new_unique())), 6002)
        self.failed(f.send(f.borrower, f.fund_ix(receipt, token_program=SYSTEM)), 6009)
        self.assert_unfunded(receipt, before)


if __name__ == "__main__":
    unittest.main()
