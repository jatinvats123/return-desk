"""Run all existing scenarios in a disposable tree against the actual v3 ELF.
Solders 0.29 no longer emits SPL instruction text. Check the raw CPI
instruction bytes and successful Token invocation instead. Closed accounts
must be gone or empty system-owned accounts. Production sources are read-only.
"""
import os, pathlib, shutil, unittest, sys, tempfile, struct, hashlib
from pathlib import Path
from solders.litesvm import LiteSVM
import solders
assert solders.__version__ == "0.29.0"
with tempfile.TemporaryDirectory() as d:
    root=Path(d)
    tests=root/'tests'
    tests.mkdir()
    for src in Path('/work/tests').glob('*.py'):
        text=src.read_text()
        text=text.replace('LiteSVM().with_spl_programs()', 'LiteSVM().with_default_programs()')
        text=text.replace('        self.assertIn("Program log: Instruction: TransferChecked", result.meta().logs())', '''        from support import TOKEN
        self.assertIn(f"Program {TOKEN} success", result.meta().logs())
        inner = [bytes(i.instruction().data) for group in result.meta().inner_instructions() for i in group]
        self.assertIn(struct.pack("<BQB", 12, PRINCIPAL, 6), inner)''')
        text=text.replace('''        self.assertEqual(closed.lamports, 0)
        self.assertEqual(bytes(closed.data), b"")
        self.assertEqual(closed.owner, SYSTEM)''','''        self.assertEqual(f.svm.get_balance(f.source) or 0, 0)
        if closed is not None:
            self.assertEqual(closed.lamports, 0)
            self.assertEqual(bytes(closed.data), b"")
            self.assertEqual(closed.owner, SYSTEM)''')
        (tests/src.name).write_text(text)
    elf=root/'target/deploy/return_desk.so'
    elf.parent.mkdir(parents=True)
    shutil.copyfile('/work/target/deploy/devnet_v3.so',elf)
    assert hashlib.sha256(elf.read_bytes()).hexdigest()=='cea863582db3b4415d27fcd78a5e4dcd82107b685914ffaff91bc2087f600808'
    os.chdir(root)
    suite=unittest.defaultTestLoader.discover(str(tests))
    assert suite.countTestCases()==24
    sys.exit(not unittest.TextTestRunner().run(suite).wasSuccessful())

