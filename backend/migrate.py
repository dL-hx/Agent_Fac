from pathlib import Path
from alembic import command
from alembic.config import Config


def upgrade() -> None:
    config = Config(str(Path(__file__).resolve().parent / "alembic.ini"))
    config.set_main_option("script_location", str(Path(__file__).resolve().parent / "alembic"))
    command.upgrade(config, "head")


if __name__ == "__main__":
    upgrade()
