"""Run from the repository root with python -m unittest discover -s backend/tests."""
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import database
from backup import build_backup_snapshot
from fastapi import HTTPException
from main import list_email_verifications, update_email_verifications
from schemas import EmailVerificationUpdate


class VerificationTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = Path(directory.name)
        config = patch.multiple(
            database, USE_POSTGRES=False, DATA_DIR=root,
            DB_PATH=root / "test.db", PDF_UPLOAD_DIR=root / "pdfs",
            VAULT_UPLOAD_DIR=root / "vault",
        )
        config.start()
        self.addCleanup(config.stop)
        database.init_db()

    def save(self, **changes):
        return update_email_verifications(EmailVerificationUpdate(**changes))

    def test_bulk_normalization_reassignment_and_clear(self):
        emails = [f"user{i}@example.org" for i in range(550)]
        labels = self.save(verified=emails + [" USER0@Example.org "])
        self.assertEqual(len(labels), 550)
        self.save(unverified=emails[:1], clear=emails[1:2])
        database.init_db()
        saved = list_email_verifications()
        self.assertEqual(saved[emails[0]], "unverified")
        self.assertNotIn(emails[1], saved)
        self.assertEqual(saved[emails[2]], "verified")
        snapshot = build_backup_snapshot()
        self.assertEqual(len(snapshot["email_verifications"]), 549)
        self.assertEqual(snapshot["clients"], [])

    def test_invalid_or_conflicting_input_has_no_partial_writes(self):
        self.save(verified=["one@example.org"])
        for address in ["TWO@example.org", "missing-domain@"]:
            with self.assertRaises(HTTPException) as error:
                self.save(verified=["two@example.org"], unverified=[address])
            self.assertEqual(error.exception.status_code, 422)
            self.assertEqual(list_email_verifications(), {"one@example.org": "verified"})
