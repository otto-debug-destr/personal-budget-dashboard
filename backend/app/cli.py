"""Command line: `python -m app.cli import <file.csv>` or `python -m app.cli hash-password`."""

import sys
from pathlib import Path

from . import auth, db, repository, settings
from .rules import load_rules


def main(argv: list[str]) -> int:
    if argv == ["hash-password"]:
        # Reads the password from stdin so it never shows up in shell history.
        print(auth.hash_password(sys.stdin.readline().rstrip("\n")))
        return 0
    if len(argv) != 2 or argv[0] != "import":
        print("usage: python -m app.cli import <releve.csv> | hash-password < fichier")
        return 2
    path = Path(argv[1])
    conn = db.connect(settings.DB_PATH)
    db.migrate(conn)
    result = repository.import_lcl_csv(conn, load_rules(settings.RULES_PATH), path.read_bytes(), path.name,
                                       settings.RAW_DIR)
    print(f"{result['operations']} opérations lues, {result['added']} ajoutées, "
          f"{result['duplicates']} doublons ignorés — contrôle des totaux OK")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
