"""Small, opt-in GitHub REST client used by the factory PR workflow.

The local worker still prepares and tests changes locally.  This module only
creates a remote pull request after an operator has pushed the branch and
explicitly called the GitHub endpoint.
"""

from __future__ import annotations

import os
import re
import secrets
import ssl
import time
from typing import Any
from urllib.parse import urlencode, urlparse

import httpx


_REPOSITORY_PATTERN = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
_OAUTH_STATES: dict[str, float] = {}


def _github_verify() -> ssl.SSLContext | bool:
    """Use the operating-system trust store for local HTTPS interception roots."""
    try:
        import truststore
    except ImportError:
        return True
    return truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT)


def _stored_setting(key: str) -> str:
    try:
        from .store import read_settings

        return str(read_settings().get(key, "")).strip()
    except Exception:
        return ""


class GitHubConfigurationError(ValueError):
    """Raised when the optional GitHub integration is not configured."""


class GitHubAPIError(RuntimeError):
    """Raised when GitHub rejects an API request."""

    def __init__(self, status_code: int, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code


def _repository(value: str | None) -> str:
    repository = str(value or os.getenv("GITHUB_REPOSITORY", "") or _stored_setting("github_repository")).strip().strip("/")
    if not repository or not _REPOSITORY_PATTERN.fullmatch(repository):
        raise GitHubConfigurationError(
            "set GITHUB_REPOSITORY to an owner/repository value"
        )
    return repository


def _api_url() -> str:
    value = os.getenv("GITHUB_API_URL", "https://api.github.com").strip().rstrip("/")
    parsed = urlparse(value)
    if parsed.scheme != "https" or not parsed.netloc or parsed.query or parsed.fragment:
        raise GitHubConfigurationError("GITHUB_API_URL must be an HTTPS URL without query parameters")
    return value


def _token() -> str:
    token = (os.getenv("GITHUB_TOKEN") or os.getenv("GH_TOKEN") or _stored_setting("github_token")).strip()
    if not token:
        raise GitHubConfigurationError(
            "set GITHUB_TOKEN (or GH_TOKEN) to enable GitHub actions"
        )
    return token


def github_status() -> dict[str, Any]:
    """Return safe integration metadata without exposing the token."""

    token_configured = bool(
        (os.getenv("GITHUB_TOKEN") or os.getenv("GH_TOKEN") or _stored_setting("github_token")).strip()
    )
    repository = str(os.getenv("GITHUB_REPOSITORY", "") or _stored_setting("github_repository")).strip().strip("/")
    login = _stored_setting("github_login")
    repository_valid = bool(_REPOSITORY_PATTERN.fullmatch(repository))
    try:
        api_url = _api_url()
        api_url_valid = True
    except GitHubConfigurationError:
        api_url = ""
        api_url_valid = False
    configured = token_configured and repository_valid and api_url_valid
    return {
        "configured": configured,
        "token_configured": token_configured,
        "repository": repository if repository_valid else "",
        "login": login,
        "base_branch": os.getenv("GITHUB_BASE_BRANCH", os.getenv("NIGHTSHIFT_PR_BASE", "main")),
        "api_url": api_url,
        "capabilities": ["pull_requests"],
        "message": "ready" if configured else "set GITHUB_TOKEN and GITHUB_REPOSITORY",
    }


def authorization_url() -> dict[str, Any]:
    """Return an official GitHub authorization link without collecting a password."""

    client_id = os.getenv("GITHUB_CLIENT_ID", "").strip()
    redirect_uri = os.getenv("GITHUB_OAUTH_REDIRECT_URI", "").strip()
    if not client_id or not redirect_uri:
        return {
            "mode": "connector",
            "configured": False,
            "url": "",
            "message": "Configure GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, and GITHUB_OAUTH_REDIRECT_URI to enable the GitHub connector.",
        }
    state = secrets.token_urlsafe(24)
    _OAUTH_STATES[state] = time.time()
    query = urlencode({"client_id": client_id, "redirect_uri": redirect_uri, "scope": os.getenv("GITHUB_OAUTH_SCOPE", "repo"), "state": state})
    return {"mode": "oauth", "configured": True, "url": f"https://github.com/login/oauth/authorize?{query}", "state": state}


async def complete_oauth(code: str, state: str) -> dict[str, Any]:
    """Exchange an OAuth callback code and keep the token in local settings."""

    issued_at = _OAUTH_STATES.pop(str(state or ""), None)
    if not issued_at or time.time() - issued_at > 600:
        raise GitHubConfigurationError("GitHub OAuth state is invalid or expired")
    client_id = os.getenv("GITHUB_CLIENT_ID", "").strip()
    client_secret = os.getenv("GITHUB_CLIENT_SECRET", "").strip()
    redirect_uri = os.getenv("GITHUB_OAUTH_REDIRECT_URI", "").strip()
    if not client_id or not client_secret or not redirect_uri:
        raise GitHubConfigurationError("GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, and GITHUB_OAUTH_REDIRECT_URI are required")
    try:
        async with httpx.AsyncClient(timeout=30, verify=_github_verify()) as client:
            token_response = await client.post("https://github.com/login/oauth/access_token", headers={"Accept": "application/json"}, json={"client_id": client_id, "client_secret": client_secret, "code": code, "redirect_uri": redirect_uri})
            token_data = token_response.json()
            if token_response.status_code >= 400 or not token_data.get("access_token"):
                raise GitHubAPIError(token_response.status_code, "GitHub OAuth token exchange failed")
            access_token = str(token_data["access_token"])
            user_response = await client.get("https://api.github.com/user", headers={"Accept": "application/vnd.github+json", "Authorization": f"Bearer {access_token}"})
            user_data = user_response.json()
    except httpx.HTTPError as exc:
        raise GitHubAPIError(502, f"GitHub OAuth request failed: {type(exc).__name__}") from exc
    if user_response.status_code >= 400:
        raise GitHubAPIError(user_response.status_code, "GitHub user lookup failed")
    from .store import update_settings

    update_settings({"github_token": access_token, "github_login": str(user_data.get("login", ""))})
    return {"ok": True, "login": user_data.get("login"), "token_stored": True}


async def create_pull_request(
    *,
    title: str,
    body: str,
    head: str,
    base: str | None = None,
    repository: str | None = None,
    draft: bool = False,
    maintainer_can_modify: bool = True,
) -> dict[str, Any]:
    """Create a pull request for an already-pushed branch.

    No local Git commands are run here.  The caller must push ``head`` first,
    which keeps the remote side effect explicit and reviewable.
    """

    token = _token()
    repo = _repository(repository)
    api_url = _api_url()
    clean_title = str(title or "").strip()
    clean_head = str(head or "").strip()
    clean_base = str(base or os.getenv("GITHUB_BASE_BRANCH") or os.getenv("NIGHTSHIFT_PR_BASE") or "main").strip()
    if not clean_title or len(clean_title) > 256:
        raise GitHubConfigurationError("pull request title must contain 1-256 characters")
    if not clean_head or not clean_base or any("\n" in value or "\r" in value for value in (clean_head, clean_base)):
        raise GitHubConfigurationError("pull request branches must be non-empty and single-line")

    url = f"{api_url}/repos/{repo}/pulls"
    payload = {
        "title": clean_title,
        "body": str(body or "")[:65_536],
        "head": clean_head,
        "base": clean_base,
        "draft": bool(draft),
        "maintainer_can_modify": bool(maintainer_can_modify),
    }
    headers = {
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token}",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    try:
        async with httpx.AsyncClient(timeout=30, verify=_github_verify()) as client:
            response = await client.post(url, headers=headers, json=payload)
    except httpx.HTTPError as exc:
        raise GitHubAPIError(502, f"GitHub request failed: {type(exc).__name__}") from exc

    if response.status_code >= 400:
        try:
            detail = response.json().get("message", response.text)
        except ValueError:
            detail = response.text
        raise GitHubAPIError(response.status_code, f"GitHub API error: {str(detail)[:500]}")

    try:
        data = response.json()
    except ValueError as exc:
        raise GitHubAPIError(502, "GitHub returned invalid JSON") from exc
    return {
        "number": data.get("number"),
        "url": data.get("html_url") or data.get("url"),
        "state": data.get("state"),
        "title": data.get("title", clean_title),
        "head": clean_head,
        "base": clean_base,
        "repository": repo,
        "draft": bool(data.get("draft", draft)),
    }


async def create_repository(
    *,
    repository: str | None = None,
    description: str = "",
    private: bool = True,
) -> dict[str, Any]:
    """Create the configured repository when the publish flow explicitly asks.

    The owner is taken from ``GITHUB_REPOSITORY``. For an organization owner,
    GitHub's organization endpoint is used. The token is never embedded in a
    clone URL or returned to the caller.
    """
    token = _token()
    repo = _repository(repository)
    owner, name = repo.split("/", 1)
    api_url = _api_url()
    headers = {
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token}",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    try:
        async with httpx.AsyncClient(timeout=30, verify=_github_verify()) as client:
            user_response = await client.get(f"{api_url}/user", headers=headers)
            if user_response.status_code >= 400:
                raise GitHubAPIError(user_response.status_code, "GitHub authentication failed")
            user = user_response.json()
            login = str(user.get("login", ""))
            endpoint = f"{api_url}/user/repos" if login.lower() == owner.lower() else f"{api_url}/orgs/{owner}/repos"
            response = await client.post(
                endpoint,
                headers=headers,
                json={"name": name, "description": str(description or "")[:1_000], "private": bool(private)},
            )
    except GitHubAPIError:
        raise
    except (httpx.HTTPError, ValueError) as exc:
        raise GitHubAPIError(502, f"GitHub request failed: {type(exc).__name__}") from exc
    if response.status_code >= 400:
        try:
            detail = response.json().get("message", response.text)
        except ValueError:
            detail = response.text
        raise GitHubAPIError(response.status_code, f"GitHub API error: {str(detail)[:500]}")
    try:
        data = response.json()
    except ValueError as exc:
        raise GitHubAPIError(502, "GitHub returned invalid JSON") from exc
    return {
        "repository": repo,
        "url": data.get("html_url") or data.get("clone_url"),
        "clone_url": data.get("clone_url"),
        "private": bool(data.get("private", private)),
    }


async def test_connection() -> dict[str, Any]:
    """Validate the configured token by querying the authenticated user."""
    try:
        token = _token()
        repository = _repository(None)
        api_url = _api_url()
    except GitHubConfigurationError as exc:
        return {"ok": False, "error": "github_not_configured", "message": str(exc)}
    headers = {
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token}",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    try:
        async with httpx.AsyncClient(timeout=20, verify=_github_verify()) as client:
            response = await client.get(f"{api_url}/user", headers=headers)
    except httpx.HTTPError as exc:
        return {"ok": False, "error": "github_connection_error", "message": type(exc).__name__}
    if response.status_code >= 400:
        message = "GitHub authentication failed" if response.status_code in {401, 403} else f"GitHub API returned HTTP {response.status_code}"
        return {"ok": False, "error": "github_api_error", "status_code": response.status_code, "message": message}
    try:
        data = response.json()
    except ValueError:
        return {"ok": False, "error": "github_connection_error", "message": "invalid_json"}
    return {"ok": True, "login": data.get("login"), "repository": repository}
