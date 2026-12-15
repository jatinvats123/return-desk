"""Execute the compiled SBF ELF locally; no RPC, deployment or funded wallet."""
import unittest
from pathlib import Path

from solders.instruction import Instruction
from solders.keypair import Keypair
from solders.litesvm import LiteSVM
from solders.pubkey import Pubkey
from solders.transaction import Transaction
from solders.transaction_metadata import FailedTransactionMetadata, TransactionMetadata


class RuntimeProbe(unittest.TestCase):
    def setUp(self):
        self.svm = LiteSVM()
        self.program_id = Pubkey.new_unique()
        self.payer = Keypair()
        self.svm.airdrop(self.payer.pubkey(), 1_000_000_000)
        elf = Path(__file__).resolve().parents[1] / "target/deploy/return_desk.so"
        self.assertTrue(elf.is_file(), "Run the SBF build first")
        self.svm.add_program_from_file(self.program_id, elf)
        self.assertTrue(self.svm.get_account(self.program_id).executable)

    def send(self, data):
        ix = Instruction(self.program_id, data, [])
        tx = Transaction.new_signed_with_payer(
            [ix], self.payer.pubkey(), [self.payer], self.svm.latest_blockhash()
        )
        return self.svm.send_transaction(tx)

    def test_compiled_program_executes_probe(self):
        result = self.send(bytes([0]))
        self.assertIsInstance(result, TransactionMetadata, str(result))
        self.assertIn("Program log: Return Desk v1: local runtime probe", result.logs())
        self.assertGreater(result.compute_units_consumed(), 0)

    def test_compiled_program_rejects_unknown_instruction(self):
        result = self.send(bytes([255]))
        self.assertIsInstance(result, FailedTransactionMetadata, str(result))
        self.assertIn("InvalidInstructionData", str(result.err()))

    def test_compiled_program_rejects_trailing_data(self):
        self.assertIsInstance(self.send(bytes([0, 1])), FailedTransactionMetadata)


if __name__ == "__main__":
    unittest.main()
