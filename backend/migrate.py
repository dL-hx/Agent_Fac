from pathlib import Path


# Keep this in one place so the startup fast path can determine whether a
# database needs Alembic without importing SQLAlchemy and Alembic first.
MIGRATION_HEAD = "0004_reviews"  # Update when adding a new Alembic revision.


def upgrade() -> None:
    from alembic import command
    from alembic.config import Config

    config = Config(str(Path(__file__).resolve().parent / "alembic.ini"))
    config.set_main_option("script_location", str(Path(__file__).resolve().parent / "alembic"))
    command.upgrade(config, "head")


if __name__ == "__main__":
    upgrade()
