"""Opt-in local workspace operations for the factory worker.

The worker deliberately keeps GitHub side effects out of this module. It can
edit files, run a caller-supplied test command, inspect the local diff, and
return a pull-request draft. Pushing, merging, and creating a remote PR remain
operator actions.
"""

from __future__ import annotations

import os
import base64
import subprocess
import shlex
import re
import difflib
from urllib.parse import unquote, urlparse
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
    secret_findings: list[str]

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
            "security": {"secret_findings": self.secret_findings, "safe_to_publish": not self.secret_findings},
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
    requested_text = str(requested or "").strip().strip("'\"")
    if requested_text.lower().startswith("file://"):
        requested_text = unquote(urlparse(requested_text).path)
        if re.match(r"^/[A-Za-z]:", requested_text):
            requested_text = requested_text[1:]
    candidate = Path(requested_text).expanduser() if requested_text else configured
    if requested_text and not candidate.is_absolute():
        candidate = configured / candidate
    # An explicitly selected absolute folder is an operator choice. Relative
    # selections remain constrained to the configured root, while a selected
    # absolute folder becomes the root for all subsequent relative file edits.
    explicitly_selected = bool(requested_text and candidate.is_absolute() and Path(requested_text).expanduser().is_absolute())
    root = candidate.resolve()
    if not explicitly_selected:
        try:
            root.relative_to(configured)
        except ValueError as exc:
            raise WorkspacePathError("requested relative workspace must stay inside NIGHTSHIFT_WORKSPACE_ROOT") from exc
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
    staged_diff = _run(["git", "diff", "--cached", "--no-ext-diff", "--no-color"], root, timeout=30)
    branch = _run(["git", "branch", "--show-current"], root, timeout=15)
    diff_text = ""
    if staged_diff.returncode == 0:
        diff_text += staged_diff.stdout
    diff_text += diff.stdout if diff.returncode == 0 else diff.stderr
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


_SECRET_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("private_key", re.compile(r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----")),
    ("github_token", re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b")),
    ("cloud_key", re.compile(r"\b(?:AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9]{20,})\b")),
    ("jwt", re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b")),
    (
        "credential_assignment",
        re.compile(r"(?i)\b(?:api[_-]?key|secret|token|password|passwd|private[_-]?key)\b\s*[:=]\s*[\"']?[A-Za-z0-9_./+=-]{16,}"),
    ),
)


def scan_git_diff(diff: str) -> list[str]:
    """Return redacted finding labels for secrets in added diff content."""
    findings: set[str] = set()
    current_path = ""
    for line in str(diff or "").splitlines():
        if line.startswith("+++ b/"):
            current_path = line[6:].strip()
            filename = Path(current_path).name.lower()
            if filename.startswith(".env") and filename != ".env.example":
                findings.add(f"sensitive_file:{current_path}")
            continue
        if not line.startswith("+") or line.startswith("+++"):
            continue
        for label, pattern in _SECRET_PATTERNS:
            if pattern.search(line[1:]):
                findings.add(label)
    return sorted(findings)


def git_publish_snapshot(root: Path) -> dict[str, str | list[str]]:
    """Validate a workspace and collect the exact data used by publishing."""
    root = Path(root).resolve()
    top = _run(["git", "rev-parse", "--show-toplevel"], root, timeout=15)
    if top.returncode != 0:
        raise WorkspacePathError("workspace is not a Git repository")
    git_root = Path(top.stdout.strip()).resolve()
    if git_root != root:
        raise WorkspacePathError("workspace must be the Git repository root")
    snapshot = git_snapshot(root)
    remote = _run(["git", "remote", "get-url", "origin"], root, timeout=15)
    return {
        "workspace": str(root),
        "branch": snapshot["branch"],
        "remote": remote.stdout.strip() if remote.returncode == 0 else "",
        "status": snapshot["status"],
        "diff": snapshot["diff"],
        "secret_findings": scan_git_diff(snapshot["diff"]),
    }


def _validate_branch(branch: str) -> str:
    value = str(branch or "").strip()
    if not value or value.startswith("-") or any(char in value for char in "\r\n\\") or ".." in value or "//" in value or "@{" in value:
        raise ValueError("invalid Git branch name")
    if not re.fullmatch(r"[A-Za-z0-9._/-]+", value):
        raise ValueError("invalid Git branch name")
    return value


def add_git_remote(root: Path, remote_url: str, remote: str = "origin") -> None:
    remote = str(remote or "origin").strip()
    if not re.fullmatch(r"[A-Za-z0-9_.-]+", remote):
        raise ValueError("invalid Git remote name")
    existing = _run(["git", "remote", "get-url", remote], root, timeout=15)
    if existing.returncode == 0:
        return
    added = _run(["git", "remote", "add", remote, str(remote_url)], root, timeout=15)
    if added.returncode != 0:
        raise ValueError(added.stderr.strip() or "git remote add failed")


def push_workspace_branch(root: Path, branch: str, remote: str = "origin", commit_message: str | None = None, paths: list[str] | None = None, commit_changes: bool = True) -> dict[str, object]:
    """Commit selected workspace changes and push one branch without a shell."""
    branch = _validate_branch(branch)
    remote = str(remote or "origin").strip()
    if not re.fullmatch(r"[A-Za-z0-9_.-]+", remote):
        raise ValueError("invalid Git remote name")
    committed = None
    if commit_changes:
        selected = [str(path).strip() for path in (paths or []) if str(path).strip()]
        if selected:
            safe_paths = [safe_workspace_path(root, path).relative_to(root).as_posix() for path in selected]
            add_args = ["git", "add", "--", *safe_paths]
        else:
            add_args = ["git", "add", "--all"]
        added = _run(add_args, root, timeout=30)
        if added.returncode != 0:
            raise ValueError(added.stderr.strip() or "git add failed")
        staged = _run(["git", "diff", "--cached", "--quiet"], root, timeout=30)
        if staged.returncode == 0:
            raise ValueError("no staged changes to publish")
        message = str(commit_message or "Nightshift worker changes").strip().replace("\r", " ").replace("\n", " ")[:200]
        if not message:
            raise ValueError("commit message is required")
        committed = _run(["git", "commit", "-m", message], root, timeout=60)
        if committed.returncode != 0:
            raise ValueError(committed.stderr.strip() or "git commit failed")
    remote_url_result = _run(["git", "remote", "get-url", remote], root, timeout=15)
    push_environment = os.environ.copy()
    token = (os.getenv("GITHUB_TOKEN") or os.getenv("GH_TOKEN") or "").strip()
    if token and remote_url_result.returncode == 0 and remote_url_result.stdout.strip().lower().startswith(("http://", "https://")):
        encoded = base64.b64encode(f"x-access-token:{token}".encode("utf-8")).decode("ascii")
        push_environment.update({
            "GIT_CONFIG_COUNT": "1",
            "GIT_CONFIG_KEY_0": "http.extraheader",
            "GIT_CONFIG_VALUE_0": f"AUTHORIZATION: basic {encoded}",
            "GIT_TERMINAL_PROMPT": "0",
        })
    pushed = subprocess.run(["git", "push", remote, f"HEAD:refs/heads/{branch}"], cwd=root, capture_output=True, text=True, timeout=120, check=False, env=push_environment)
    if pushed.returncode != 0:
        raise ValueError(pushed.stderr.strip() or "git push failed")
    return {"branch": branch, "remote": remote, "commit": committed.stdout.strip()[-2_000:] if committed else "", "push": pushed.stdout.strip()[-2_000:]}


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
    secret_findings = scan_git_diff(snapshot["diff"])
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
        secret_findings=secret_findings,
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
        "secret_findings": result.secret_findings,
        "publish_ready": result.passed and not result.secret_findings,
        "instructions": "Review the diff, commit locally, push the branch, then create the GitHub PR manually.",
    }
