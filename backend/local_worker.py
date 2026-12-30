"""Opt-in local workspace operations for the factory worker.

The worker deliberately keeps GitHub side effects out of this module. It can
edit files, run a caller-supplied test command, inspect the local diff, and
return a pull-request draft. Pushing, merging, and creating a remote PR remain
operator actions.
"""

from __future__ import annotations

import os
import subprocess
import shlex
import re
import difflib
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable


class LocalWorkerDisabled(RuntimeError):
    """Raised when a local operation has not been explicitly enabled."""


class WorkspacePathError(ValueError):
    """Raised when an edit escapes the configured workspace."""


@dataclass(frozen=True)
class WorkspaceResult:
    workspace: str
    edited_files: list[str]
    test_command: str
    test_returncode: int | None
    test_stdout: str
    test_stderr: str
    diff: str
    status: str
    branch: str
    passed: bool

    def as_dict(self) -> dict[str, Any]:
        return {
            "workspace": self.workspace,
            "edited_files": self.edited_files,
            "test": {
                "command": self.test_command,
                "returncode": self.test_returncode,
                "stdout": self.test_stdout,
                "stderr": self.test_stderr,
                "passed": self.test_returncode == 0 if self.test_returncode is not None else None,
            },
            "git": {"diff": self.diff, "status": self.status, "branch": self.branch},
            "passed": self.passed,
        }


def _truthy(value: str | None) -> bool:
    return str(value or "").strip().lower() in {"1", "true", "yes", "on", "enabled", "granted"}


def local_worker_enabled(settings: dict[str, str] | None = None) -> bool:
    """Check the explicit local permission gate.

    Environment configuration is useful for headless deployments. The persisted
    setting is the operator-facing switch in the dashboard. Either one can grant
    the permission, while the default remains disabled.
    """
    values = settings or {}
    return _truthy(os.getenv("NIGHTSHIFT_LOCAL_WORKER_ENABLED")) or _truthy(values.get("worker_permission"))


def workspace_root(requested: str | None = None) -> Path:
    configured = Path(os.getenv("NIGHTSHIFT_WORKSPACE_ROOT") or Path(__file__).resolve().parent.parent).expanduser().resolve()
    root = Path(requested).expanduser().resolve() if requested else configured
    try:
        root.relative_to(configured)
    except ValueError as exc:
        raise WorkspacePathError("requested workspace must stay inside NIGHTSHIFT_WORKSPACE_ROOT") from exc
    if not root.exists() or not root.is_dir():
        raise WorkspacePathError(f"workspace does not exist: {root}")
    return root


def safe_workspace_path(root: Path, relative_path: str) -> Path:
    value = str(relative_path or "").strip().replace("\\", "/")
    if not value or value.startswith("/") or value.startswith("~"):
        raise WorkspacePathError("file path must be relative to the workspace")
    candidate = (root / value).resolve()
    try:
        candidate.relative_to(root)
    except ValueError as exc:
        raise WorkspacePathError(f"file path escapes workspace: {relative_path}") from exc
    if ".git" in candidate.relative_to(root).parts:
        raise WorkspacePathError("editing .git is not allowed")
    return candidate


def _normalise_files(files: Any) -> list[tuple[str, str]]:
    if files is None:
        return []
    if isinstance(files, dict):
        return [(str(path), str(content)) for path, content in files.items()]
    if not isinstance(files, Iterable) or isinstance(files, (str, bytes)):
        raise ValueError("files must be an object or a list of {path, content}")
    result: list[tuple[str, str]] = []
    for item in files:
        if not isinstance(item, dict) or not item.get("path"):
            raise ValueError("each file edit needs path and content")
        result.append((str(item["path"]), str(item.get("content", ""))))
    return result


def apply_file_edits(root: Path, files: Any) -> list[str]:
    edited: list[str] = []
    for relative_path, content in _normalise_files(files):
        if len(content.encode("utf-8")) > 2_000_000:
            raise ValueError(f"file edit is too large: {relative_path}")
        destination = safe_workspace_path(root, relative_path)
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(content, encoding="utf-8")
        edited.append(destination.relative_to(root).as_posix())
    return edited


def _run(command: list[str], root: Path, timeout: int = 30) -> subprocess.CompletedProcess[str]:
    return subprocess.run(command, cwd=root, capture_output=True, text=True, timeout=timeout, check=False)


def git_snapshot(root: Path) -> dict[str, str]:
    status = _run(["git", "status", "--short"], root, timeout=15)
    diff = _run(["git", "diff", "--no-ext-diff", "--no-color"], root, timeout=30)
    branch = _run(["git", "branch", "--show-current"], root, timeout=15)
    diff_text = diff.stdout if diff.returncode == 0 else diff.stderr
    if status.returncode == 0:
        for line in status.stdout.splitlines():
            if not line.startswith("?? "):
                continue
            relative = line[3:].strip()
            try:
                untracked = safe_workspace_path(root, relative)
                content = untracked.read_text(encoding="utf-8").splitlines(keepends=True)
            except (OSError, UnicodeDecodeError, WorkspacePathError):
                continue
            diff_text += "".join(difflib.unified_diff([], content, fromfile="/dev/null", tofile=f"b/{relative}"))
    return {
        "status": status.stdout.strip() if status.returncode == 0 else status.stderr.strip(),
        "diff": diff_text,
        "branch": branch.stdout.strip() if branch.returncode == 0 else "",
    }


def run_workspace(
    *,
    files: Any = None,
    test_command: str | None = None,
    requested_workspace: str | None = None,
    timeout_seconds: int = 120,
    settings: dict[str, str] | None = None,
) -> WorkspaceResult:
    if not local_worker_enabled(settings):
        raise LocalWorkerDisabled("local worker permission is disabled")
    root = workspace_root(requested_workspace)
    edited = apply_file_edits(root, files)
    command = str(test_command or os.getenv("NIGHTSHIFT_TEST_COMMAND", "")).strip()
    if not edited and not command:
        raise ValueError("provide at least one file edit or test command")
    returncode: int | None = None
    stdout = ""
    stderr = ""
    if command:
        allowed_prefix = re.compile(r"^(python(?:\.exe)?|py|pytest|npm(?:\.cmd)?|pnpm(?:\.cmd)?|yarn(?:\.cmd)?|node(?:\.exe)?)\b", re.IGNORECASE)
        if not allowed_prefix.match(command):
            raise ValueError("test command must start with an approved executable")
        try:
            argv = shlex.split(command, posix=True)
        except ValueError as exc:
            raise ValueError("invalid test command quoting") from exc
        # On Windows, npm and the other JavaScript package managers are
        # installed as command shims such as npm.cmd. Resolve those shims
        # explicitly because subprocess.run does not invoke a shell here.
        if os.name == "nt" and argv and argv[0].lower() in {"npm", "pnpm", "yarn"}:
            argv[0] = f"{argv[0]}.cmd"
        try:
            completed = subprocess.run(
                argv,
                cwd=root,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=max(1, min(int(timeout_seconds), 600)),
                check=False,
            )
            returncode, stdout, stderr = completed.returncode, completed.stdout[-20_000:], completed.stderr[-20_000:]
        except subprocess.TimeoutExpired as exc:
            returncode = 124
            stdout = str(exc.stdout or "")[-20_000:]
            stderr = f"test command timed out after {timeout_seconds}s"
    snapshot = git_snapshot(root)
    passed = returncode in (None, 0)
    return WorkspaceResult(
        workspace=str(root),
        edited_files=edited,
        test_command=command,
        test_returncode=returncode,
        test_stdout=stdout,
        test_stderr=stderr,
        diff=snapshot["diff"],
        status=snapshot["status"],
        branch=snapshot["branch"],
        passed=passed,
    )


def prepare_pull_request(result: WorkspaceResult, title: str | None = None, body: str | None = None) -> dict[str, Any]:
    """Build a local PR draft without creating, pushing, or merging anything."""
    subject = (title or "Nightshift worker changes").strip()[:200]
    description = (body or "Local worker changes prepared for operator review.").strip()[:10_000]
    return {
        "title": subject,
        "body": description,
        "branch": result.branch,
        "base": os.getenv("NIGHTSHIFT_PR_BASE", "main"),
        "workspace": result.workspace,
        "changed_files": result.edited_files,
        "diff": result.diff,
        "test": {
            "command": result.test_command,
            "returncode": result.test_returncode,
            "passed": result.passed,
        },
        "remote_created": False,
        "pushed": False,
        "merged": False,
        "instructions": "Review the diff, commit locally, push the branch, then create the GitHub PR manually.",
    }
